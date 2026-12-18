import { randomBytes } from "node:crypto";
import { ObjectId, type Filter } from "mongodb";
import type Stripe from "stripe";
import { env } from "../../config/env.js";
import {
  feeToStripeAmount,
  getStripe,
  getStripeCheckoutUrls,
  isStripeConfigured,
  isStripeNotFoundError,
  PAYMENT_CURRENCY,
  PAYMENT_WINDOW_MS,
} from "../../lib/stripe.js";
import { ApiError } from "../../utils/ApiError.js";
import { isObjectIdString, toObjectId } from "../../utils/objectId.js";
import {
  buildPaginationMeta,
  escapeRegex,
  type PaginationMeta,
} from "../../utils/pagination.js";
import { appointmentsCollection } from "../appointment/appointment.model.js";
import { releaseSlotForAppointment } from "../appointment/appointment.slot.js";
import type { AppointmentDocument } from "../appointment/appointment.interface.js";
import { slotsCollection } from "../slot/slot.model.js";
import { usersCollection } from "../user/user.service.js";
import {
  PAYMENT_EXPIRED_CANCELLATION_REASON,
  PAYMENT_EXPIRED_HISTORY_NOTE,
  type AppointmentPaymentInfoDTO,
  type CheckoutSessionResponseDTO,
  type CheckoutSessionResultDTO,
  type PaymentAppointmentSummaryDTO,
  type PaymentStatus,
  type TransactionDTO,
  type TransactionDocument,
  type TransactionPatientDTO,
} from "./payment.interface.js";
import { stripeEventsCollection, transactionsCollection } from "./payment.model.js";
import type {
  AdminTransactionListQuery,
  PatientTransactionListQuery,
} from "./payment.validation.js";

const CONCURRENT_SESSION_WAIT_ATTEMPTS = 6;
const CONCURRENT_SESSION_WAIT_MS = 200;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function generateTransactionCode(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const random = randomBytes(4).toString("hex").toUpperCase();
  return `TXN-${year}${month}${day}-${random}`;
}

function extractPaymentIntentId(session: Stripe.Checkout.Session): string | null {
  const paymentIntent = session.payment_intent;
  if (!paymentIntent) return null;
  return typeof paymentIntent === "string" ? paymentIntent : paymentIntent.id;
}

function isSessionPaid(session: Stripe.Checkout.Session): boolean {
  return session.payment_status === "paid";
}

function getAppointmentPaymentStatus(appointment: AppointmentDocument): PaymentStatus {
  return appointment.paymentStatus ?? "unpaid";
}

function isAppointmentPayable(
  appointment: AppointmentDocument,
  now: Date,
): boolean {
  const paymentStatus = getAppointmentPaymentStatus(appointment);
  const paymentDeadline = appointment.paymentDeadline ?? null;
  return (
    paymentStatus === "unpaid" &&
    (appointment.status === "pending" || appointment.status === "confirmed") &&
    appointment.startAt.getTime() > now.getTime() &&
    (paymentDeadline === null || paymentDeadline.getTime() > now.getTime())
  );
}

function toTransactionDTO(
  doc: TransactionDocument,
  patient?: TransactionPatientDTO | null,
): TransactionDTO {
  const dto: TransactionDTO = {
    id: doc._id.toHexString(),
    code: doc.code,
    appointmentId: doc.appointmentId.toHexString(),
    appointmentCode: doc.appointmentCode,
    slotId: doc.slotId.toHexString(),
    patientId: doc.patientId.toHexString(),
    providerId: doc.providerId.toHexString(),
    providerName: doc.providerName,
    amount: doc.amount,
    amountCents: doc.amountCents,
    currency: doc.currency,
    status: doc.status,
    stripeCheckoutSessionId: doc.stripeCheckoutSessionId ?? null,
    stripePaymentIntentId: doc.stripePaymentIntentId ?? null,
    stripeEventId: doc.stripeEventId ?? null,
    failureReason: doc.failureReason ?? null,
    paymentDeadline: doc.paymentDeadline.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    paidAt: doc.paidAt ? doc.paidAt.toISOString() : null,
    failedAt: doc.failedAt ? doc.failedAt.toISOString() : null,
    expiredAt: doc.expiredAt ? doc.expiredAt.toISOString() : null,
  };
  if (patient !== undefined) {
    dto.patient = patient;
  }
  return dto;
}

function toAppointmentPaymentSummary(
  appointment: AppointmentDocument,
  transaction?: TransactionDocument | null,
): PaymentAppointmentSummaryDTO {
  return {
    id: appointment._id.toHexString(),
    code: appointment.code,
    status: appointment.status,
    paymentStatus: getAppointmentPaymentStatus(appointment),
    paymentDeadline: appointment.paymentDeadline
      ? appointment.paymentDeadline.toISOString()
      : null,
    paidAt: appointment.paidAt ? appointment.paidAt.toISOString() : null,
    providerName: appointment.providerName,
    date: appointment.date,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    mode: appointment.mode,
    consultationFee: appointment.consultationFee,
    currency: transaction?.currency ?? PAYMENT_CURRENCY,
  };
}

async function setAppointmentDeadlineIfMissing(
  appointmentId: ObjectId,
  deadline: Date,
  now: Date,
): Promise<void> {
  await appointmentsCollection().updateOne(
    {
      _id: appointmentId,
      paymentDeadline: null,
      paymentStatus: { $nin: ["paid", "expired"] },
    },
    { $set: { paymentDeadline: deadline, updatedAt: now } },
  );
}

async function expireOpenSessionForFailedTransaction(
  transaction: TransactionDocument,
): Promise<void> {
  if (!isStripeConfigured() || !transaction.stripeCheckoutSessionId) return;
  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(
      transaction.stripeCheckoutSessionId,
    );
    if (session.status === "open" && !isSessionPaid(session)) {
      await stripe.checkout.sessions.expire(session.id);
    }
  } catch (error) {
    console.error(
      "[payments] Could not close checkout session after payment failure:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}

async function tryReinstateExpiredAppointment(
  appointment: AppointmentDocument,
  now: Date,
): Promise<AppointmentDocument> {
  const claimed = await slotsCollection().findOneAndUpdate(
    {
      _id: appointment.slotId,
      status: "available",
      appointmentId: null,
      startAt: { $gt: now },
    },
    {
      $set: {
        status: "booked",
        appointmentId: appointment._id,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );

  if (claimed) {
    const reinstated = await appointmentsCollection().findOneAndUpdate(
      {
        _id: appointment._id,
        status: "cancelled",
        cancelledBy: "system",
      },
      {
        $set: {
          status: "pending",
          cancelledAt: null,
          cancelledBy: null,
          cancellationReason: null,
          updatedAt: now,
        },
        $push: {
          statusHistory: {
            status: "pending",
            changedAt: now,
            note: "Payment received after expiry; appointment reinstated",
          },
        },
      },
      { returnDocument: "after" },
    );
    if (reinstated) {
      return reinstated;
    }
    await slotsCollection().updateOne(
      { _id: appointment.slotId, appointmentId: appointment._id, status: "booked" },
      { $set: { status: "available", appointmentId: null, updatedAt: new Date() } },
    );
  }

  await appointmentsCollection().updateOne(
    { _id: appointment._id },
    {
      $push: {
        statusHistory: {
          status: "cancelled",
          changedAt: now,
          note: "Payment received after appointment cancellation; support follow-up required",
        },
      },
    },
  );
  return (await appointmentsCollection().findOne({ _id: appointment._id })) ?? appointment;
}

async function finalizeTransactionPaid(
  transaction: TransactionDocument,
  options: {
    paymentIntentId?: string | null;
    eventId?: string | null;
    paidAt?: Date | null;
  },
): Promise<{ transaction: TransactionDocument; appointment: AppointmentDocument | null }> {
  const now = options.paidAt ?? new Date();
  const setFields: Partial<TransactionDocument> = {
    status: "paid",
    active: false,
    paidAt: now,
    failureReason: null,
    updatedAt: now,
  };
  if (options.paymentIntentId) {
    setFields.stripePaymentIntentId = options.paymentIntentId;
  }
  if (options.eventId) {
    setFields.stripeEventId = options.eventId;
  }

  let updatedTransaction = await transactionsCollection().findOneAndUpdate(
    { _id: transaction._id, status: { $ne: "paid" } },
    { $set: setFields },
    { returnDocument: "after" },
  );
  if (!updatedTransaction) {
    updatedTransaction = await transactionsCollection().findOne({ _id: transaction._id });
    if (!updatedTransaction) {
      throw new Error("Transaction not found during payment finalization.");
    }
    if (updatedTransaction.status !== "paid") {
      updatedTransaction =
        (await transactionsCollection().findOneAndUpdate(
          { _id: transaction._id },
          { $set: setFields },
          { returnDocument: "after" },
        )) ?? updatedTransaction;
    }
  }

  const existingAppointment = await appointmentsCollection().findOne({
    _id: updatedTransaction.appointmentId,
  });

  let updatedAppointment = await appointmentsCollection().findOneAndUpdate(
    {
      _id: updatedTransaction.appointmentId,
      paymentStatus: { $ne: "paid" },
    },
    {
      $set: {
        paymentStatus: "paid",
        paidAt: now,
        latestTransactionId: updatedTransaction._id,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  let appointment = updatedAppointment ?? existingAppointment;

  if (
    appointment &&
    appointment.status === "cancelled" &&
    appointment.cancelledBy === "system" &&
    appointment.cancellationReason === PAYMENT_EXPIRED_CANCELLATION_REASON
  ) {
    appointment = await tryReinstateExpiredAppointment(appointment, now);
  }

  return { transaction: updatedTransaction, appointment };
}

async function findTransactionForSession(
  session: Stripe.Checkout.Session,
): Promise<TransactionDocument | null> {
  let transaction = await transactionsCollection().findOne({
    stripeCheckoutSessionId: session.id,
  });
  if (transaction) return transaction;

  const metadataTransactionId = session.metadata?.transactionId;
  if (!metadataTransactionId || !isObjectIdString(metadataTransactionId)) {
    return null;
  }
  transaction = await transactionsCollection().findOne({
    _id: new ObjectId(metadataTransactionId),
  });
  if (!transaction) return null;

  const metadataAppointmentId = session.metadata?.appointmentId;
  if (
    metadataAppointmentId &&
    metadataAppointmentId !== transaction.appointmentId.toHexString()
  ) {
    return null;
  }
  if (
    transaction.stripeCheckoutSessionId &&
    transaction.stripeCheckoutSessionId !== session.id
  ) {
    return null;
  }

  await transactionsCollection().updateOne(
    { _id: transaction._id, stripeCheckoutSessionId: null },
    {
      $set: {
        stripeCheckoutSessionId: session.id,
        checkoutUrl: session.url ?? transaction.checkoutUrl,
        stripePaymentIntentId:
          extractPaymentIntentId(session) ?? transaction.stripePaymentIntentId,
        updatedAt: new Date(),
      },
    },
  );
  return (await transactionsCollection().findOne({ _id: transaction._id })) ?? transaction;
}

async function finalizeTransactionPaidFromSession(
  session: Stripe.Checkout.Session,
  eventId: string | null,
): Promise<{ transaction: TransactionDocument; appointment: AppointmentDocument | null } | null> {
  const transaction = await findTransactionForSession(session);
  if (!transaction) return null;

  const sessionCurrency = (session.currency ?? "").toLowerCase();
  if (
    session.amount_total !== transaction.amountCents ||
    sessionCurrency !== transaction.currency
  ) {
    throw new Error(
      `Stripe payment amount does not match the stored appointment fee for transaction ${transaction.code}.`,
    );
  }

  return finalizeTransactionPaid(transaction, {
    paymentIntentId: extractPaymentIntentId(session),
    eventId,
    paidAt: new Date(),
  });
}

async function markTransactionFailed(
  transactionId: ObjectId,
  reason: string,
  eventId: string | null,
  now: Date,
): Promise<void> {
  const setFields: Partial<TransactionDocument> = {
    status: "failed",
    active: false,
    failedAt: now,
    failureReason: reason,
    updatedAt: now,
  };
  if (eventId) {
    setFields.stripeEventId = eventId;
  }
  await transactionsCollection().updateOne(
    { _id: transactionId, status: "unpaid" },
    { $set: setFields },
  );
}

async function markTransactionExpired(
  transactionId: ObjectId,
  eventId: string | null,
  now: Date,
): Promise<void> {
  const setFields: Partial<TransactionDocument> = {
    status: "expired",
    active: false,
    expiredAt: now,
    updatedAt: now,
  };
  if (eventId) {
    setFields.stripeEventId = eventId;
  }
  await transactionsCollection().updateOne(
    { _id: transactionId, status: "unpaid" },
    { $set: setFields },
  );
}

async function tryReuseOrResolveActiveTransaction(
  initialTransaction: TransactionDocument,
  appointment: AppointmentDocument,
  now: Date,
): Promise<CheckoutSessionResponseDTO | null> {
  let transaction = initialTransaction;

  await setAppointmentDeadlineIfMissing(
    appointment._id,
    transaction.paymentDeadline,
    now,
  );

  if (transaction.status === "paid") {
    throw new ApiError(409, "This appointment has already been paid.");
  }
  if (transaction.paymentDeadline.getTime() <= now.getTime()) {
    await expireAppointmentPayment(appointment._id, now);
    throw new ApiError(409, "The payment window for this appointment has expired.");
  }
  if (transaction.status !== "unpaid") {
    if (transaction.active) {
      await transactionsCollection().updateOne(
        { _id: transaction._id, status: { $ne: "paid" } },
        { $set: { active: false, updatedAt: now } },
      );
    }
    return null;
  }

  if (!transaction.stripeCheckoutSessionId) {
    for (let attempt = 0; attempt < CONCURRENT_SESSION_WAIT_ATTEMPTS; attempt += 1) {
      await sleep(CONCURRENT_SESSION_WAIT_MS);
      const fresh = await transactionsCollection().findOne({ _id: transaction._id });
      if (!fresh) return null;
      if (fresh.status === "paid") {
        throw new ApiError(409, "This appointment has already been paid.");
      }
      if (fresh.status !== "unpaid") return null;
      transaction = fresh;
      if (transaction.stripeCheckoutSessionId) break;
    }
    if (!transaction.stripeCheckoutSessionId) {
      throw new ApiError(
        409,
        "A checkout session is already being prepared. Please try again in a moment.",
      );
    }
  }

  if (!isStripeConfigured()) {
    throw new ApiError(
      503,
      "Online payments are not configured on the server. Please contact support.",
    );
  }

  const stripe = getStripe();
  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(transaction.stripeCheckoutSessionId);
  } catch (error) {
    if (isStripeNotFoundError(error)) {
      await markTransactionExpired(transaction._id, null, now);
      return null;
    }
    throw new ApiError(
      502,
      "Unable to verify the current checkout session. Please try again.",
    );
  }

  if (isSessionPaid(session)) {
    await finalizeTransactionPaidFromSession(session, null);
    throw new ApiError(409, "This appointment has already been paid.");
  }
  if (session.status === "open") {
    const checkoutUrl = transaction.checkoutUrl ?? session.url;
    if (checkoutUrl) {
      if (!transaction.checkoutUrl) {
        await transactionsCollection().updateOne(
          { _id: transaction._id },
          { $set: { checkoutUrl, updatedAt: now } },
        );
      }
      return {
        checkoutUrl,
        sessionId: transaction.stripeCheckoutSessionId,
        reused: true,
        transaction: toTransactionDTO({ ...transaction, checkoutUrl }),
        paymentDeadline: transaction.paymentDeadline.toISOString(),
      };
    }
  }
  if (session.status === "complete") {
    throw new ApiError(
      409,
      "Your payment is still being processed by Stripe. Please wait a moment and check again.",
    );
  }

  await markTransactionExpired(transaction._id, null, now);
  return null;
}

export async function createCheckoutSession(
  patientId: ObjectId,
  appointmentIdInput: string,
): Promise<CheckoutSessionResponseDTO> {
  const appointmentId = toObjectId(appointmentIdInput, "Appointment not found.");
  let appointment = await appointmentsCollection().findOne({
    _id: appointmentId,
    patientId,
  });
  if (!appointment) {
    throw new ApiError(404, "Appointment not found.");
  }

  const now = new Date();
  if (
    appointment.paymentDeadline &&
    appointment.paymentDeadline.getTime() <= now.getTime() &&
    getAppointmentPaymentStatus(appointment) === "unpaid"
  ) {
    await expireAppointmentPayment(appointment._id, now);
    appointment = await appointmentsCollection().findOne({
      _id: appointmentId,
      patientId,
    });
    if (!appointment) {
      throw new ApiError(404, "Appointment not found.");
    }
  }

  const paymentStatus = getAppointmentPaymentStatus(appointment);
  if (paymentStatus === "paid") {
    throw new ApiError(409, "This appointment has already been paid.");
  }
  if (paymentStatus === "expired") {
    throw new ApiError(409, "The payment window for this appointment has expired.");
  }
  if (
    appointment.status !== "pending" &&
    appointment.status !== "confirmed"
  ) {
    throw new ApiError(409, "This appointment can no longer be paid for.");
  }
  if (appointment.startAt.getTime() <= now.getTime()) {
    throw new ApiError(
      409,
      "This appointment has already started and can no longer be paid.",
    );
  }
  if (!isStripeConfigured()) {
    throw new ApiError(
      503,
      "Online payments are not configured on the server. Please contact support.",
    );
  }

  const charge = feeToStripeAmount(appointment.consultationFee);

  const existingActive = await transactionsCollection().findOne({
    appointmentId: appointment._id,
    active: true,
  });
  if (existingActive) {
    const reused = await tryReuseOrResolveActiveTransaction(
      existingActive,
      appointment,
      now,
    );
    if (reused) return reused;
  }

  // The 15-minute window starts from the existing deadline when one exists and
  // is persisted on the appointment only after Stripe successfully creates the
  // Checkout Session. A later retry never extends it.
  const deadline =
    appointment.paymentDeadline ??
    new Date(now.getTime() + PAYMENT_WINDOW_MS);
  if (deadline.getTime() <= now.getTime()) {
    await expireAppointmentPayment(appointment._id, now);
    throw new ApiError(409, "The payment window for this appointment has expired.");
  }

  const stripe = getStripe();
  const { successUrl, cancelUrl } = getStripeCheckoutUrls();
  const metadata: Record<string, string> = {
    appointmentId: appointment._id.toHexString(),
    appointmentCode: appointment.code,
    patientId: patientId.toHexString(),
    providerId: appointment.providerId.toHexString(),
  };

  let transaction: TransactionDocument | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const transactionId = new ObjectId();
    const doc: TransactionDocument = {
      _id: transactionId,
      code: generateTransactionCode(now),
      appointmentId: appointment._id,
      appointmentCode: appointment.code,
      slotId: appointment.slotId,
      patientId,
      providerId: appointment.providerId,
      providerName: appointment.providerName,
      amount: charge.amount,
      amountCents: charge.amountCents,
      currency: charge.currency,
      status: "unpaid",
      active: true,
      stripeCheckoutSessionId: null,
      checkoutUrl: null,
      stripePaymentIntentId: null,
      stripeEventId: null,
      failureReason: null,
      paymentDeadline: deadline,
      createdAt: now,
      updatedAt: now,
      paidAt: null,
      failedAt: null,
      expiredAt: null,
    };
    metadata.transactionId = transactionId.toHexString();

    try {
      await transactionsCollection().insertOne(doc);
      transaction = doc;
      break;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const activeNow = await transactionsCollection().findOne({
        appointmentId: appointment._id,
        active: true,
      });
      if (activeNow) {
        const reused = await tryReuseOrResolveActiveTransaction(
          activeNow,
          appointment,
          now,
        );
        if (reused) return reused;
      }
      // Otherwise the generated transaction code collided; retry with a new code.
    }
  }

  if (!transaction) {
    throw new ApiError(
      500,
      "Unable to create a payment transaction. Please try again.",
    );
  }

  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        client_reference_id: appointment._id.toHexString(),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: charge.currency,
              unit_amount: charge.amountCents,
              product_data: {
                name: `Consultation with ${appointment.providerName}`,
                description: `${appointment.code} · ${appointment.date} ${appointment.startTime}-${appointment.endTime}`,
              },
            },
          },
        ],
        metadata,
        payment_intent_data: { metadata },
        success_url: successUrl,
        cancel_url: cancelUrl,
      },
      { idempotencyKey: `checkout-session-${transaction._id.toHexString()}` },
    );
    if (!session.url) {
      throw new Error("Stripe did not return a Checkout URL.");
    }

    const updatedAt = new Date();
    const updated = await transactionsCollection().findOneAndUpdate(
      { _id: transaction._id },
      {
        $set: {
          stripeCheckoutSessionId: session.id,
          checkoutUrl: session.url,
          stripePaymentIntentId: extractPaymentIntentId(session),
          updatedAt,
        },
      },
      { returnDocument: "after" },
    );
    await appointmentsCollection().updateOne(
      { _id: appointment._id, paymentStatus: { $nin: ["paid", "expired"] } },
      { $set: { latestTransactionId: transaction._id, updatedAt } },
    );
    await setAppointmentDeadlineIfMissing(appointment._id, deadline, updatedAt);

    const finalTransaction = updated ?? {
      ...transaction,
      stripeCheckoutSessionId: session.id,
      checkoutUrl: session.url,
      stripePaymentIntentId: extractPaymentIntentId(session),
    };
    return {
      checkoutUrl: session.url,
      sessionId: session.id,
      reused: false,
      transaction: toTransactionDTO(finalTransaction),
      paymentDeadline: deadline.toISOString(),
    };
  } catch (error) {
    const failedAt = new Date();
    await transactionsCollection().updateOne(
      { _id: transaction._id, status: "unpaid" },
      {
        $set: {
          status: "failed",
          active: false,
          failedAt,
          failureReason: "Unable to start Stripe Checkout.",
          updatedAt: failedAt,
        },
      },
    );
    if (error instanceof ApiError) throw error;
    console.error(
      "[payments] Stripe Checkout Session creation failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    throw new ApiError(
      502,
      "Unable to start Stripe Checkout. Please try again.",
    );
  }
}

export async function expireAppointmentPayment(
  appointmentId: ObjectId,
  now = new Date(),
): Promise<{ cancelled: boolean; paid: boolean }> {
  const appointment = await appointmentsCollection().findOne({ _id: appointmentId });
  if (!appointment) return { cancelled: false, paid: false };

  if (getAppointmentPaymentStatus(appointment) === "paid") {
    return { cancelled: false, paid: true };
  }
  if (
    appointment.paymentDeadline &&
    appointment.paymentDeadline.getTime() > now.getTime()
  ) {
    return { cancelled: false, paid: false };
  }

  if (appointment.status !== "pending" && appointment.status !== "confirmed") {
    await expireActiveCheckoutForAppointment(appointment._id, now);
    return { cancelled: false, paid: false };
  }

  const unpaidTransactions = await transactionsCollection()
    .find({ appointmentId, status: "unpaid" })
    .toArray();
  let stripe: Stripe | null = null;
  if (isStripeConfigured()) {
    stripe = getStripe();
  }

  for (const transaction of unpaidTransactions) {
    if (!stripe || !transaction.stripeCheckoutSessionId) {
      await markTransactionExpired(transaction._id, null, now);
      continue;
    }

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.retrieve(
        transaction.stripeCheckoutSessionId,
      );
    } catch (error) {
      if (isStripeNotFoundError(error)) {
        await markTransactionExpired(transaction._id, null, now);
        continue;
      }
      throw new ApiError(
        502,
        "Unable to verify the payment status with Stripe. Please try again shortly.",
      );
    }

    if (isSessionPaid(session)) {
      await finalizeTransactionPaidFromSession(session, null);
      return { cancelled: false, paid: true };
    }

    if (session.status === "open") {
      try {
        session = await stripe.checkout.sessions.expire(session.id);
      } catch {
        // Expiring fails when the session completed concurrently; re-check it.
        try {
          session = await stripe.checkout.sessions.retrieve(session.id);
        } catch {
          throw new ApiError(
            502,
            "Unable to verify the payment status with Stripe. Please try again shortly.",
          );
        }
      }
      if (isSessionPaid(session)) {
        await finalizeTransactionPaidFromSession(session, null);
        return { cancelled: false, paid: true };
      }
      if (session.status === "open") {
        throw new ApiError(
          502,
          "Unable to expire the checkout session. Will retry shortly.",
        );
      }
    }

    await markTransactionExpired(transaction._id, null, now);
  }

  const cancelled = await appointmentsCollection().findOneAndUpdate(
    {
      _id: appointmentId,
      status: { $in: ["pending", "confirmed"] },
      paymentStatus: { $nin: ["paid", "expired"] },
      paymentDeadline: { $ne: null, $lte: now },
    },
    {
      $set: {
        status: "cancelled",
        cancelledAt: now,
        cancelledBy: "system",
        cancellationReason: PAYMENT_EXPIRED_CANCELLATION_REASON,
        paymentStatus: "expired",
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: "cancelled",
          changedAt: now,
          note: PAYMENT_EXPIRED_HISTORY_NOTE,
        },
      },
    },
    { returnDocument: "after" },
  );

  if (cancelled) {
    await releaseSlotForAppointment(cancelled, now);
    await transactionsCollection().updateMany(
      { appointmentId, status: "unpaid" },
      {
        $set: {
          status: "expired",
          active: false,
          expiredAt: now,
          updatedAt: now,
        },
      },
    );
    return { cancelled: true, paid: false };
  }

  const refreshed = await appointmentsCollection().findOne({ _id: appointmentId });
  return {
    cancelled: false,
    paid: refreshed ? getAppointmentPaymentStatus(refreshed) === "paid" : false,
  };
}

/**
 * Best-effort cleanup when an appointment is cancelled or closed before the
 * payment deadline: expire any open Checkout Session and close unpaid attempts.
 * Never fails the caller's cancellation operation.
 */
export async function expireActiveCheckoutForAppointment(
  appointmentId: ObjectId,
  now = new Date(),
): Promise<void> {
  try {
    const unpaidTransactions = await transactionsCollection()
      .find({ appointmentId, status: "unpaid" })
      .toArray();
    if (unpaidTransactions.length === 0) return;

    const stripe = isStripeConfigured() ? getStripe() : null;
    for (const transaction of unpaidTransactions) {
      let paidDetected = false;
      if (stripe && transaction.stripeCheckoutSessionId) {
        try {
          let session = await stripe.checkout.sessions.retrieve(
            transaction.stripeCheckoutSessionId,
          );
          if (isSessionPaid(session)) {
            await finalizeTransactionPaidFromSession(session, null);
            paidDetected = true;
          } else if (session.status === "open") {
            try {
              session = await stripe.checkout.sessions.expire(session.id);
            } catch {
              session = await stripe.checkout.sessions.retrieve(session.id);
            }
            if (isSessionPaid(session)) {
              await finalizeTransactionPaidFromSession(session, null);
              paidDetected = true;
            }
          }
        } catch (error) {
          if (isStripeNotFoundError(error)) {
            paidDetected = false;
          } else {
            console.error(
              "[payments] Could not verify checkout session during cancellation:",
              error instanceof Error ? error.message : "unknown error",
            );
            continue;
          }
        }
      }
      if (!paidDetected) {
        await markTransactionExpired(transaction._id, null, now);
      }
    }
  } catch (error) {
    console.error(
      "[payments] Failed to clean up checkout sessions for appointment:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}

export async function expireOverduePaymentsForPatient(
  patientId: ObjectId,
  now = new Date(),
): Promise<void> {
  const overdue = await appointmentsCollection()
    .find({
      patientId,
      paymentStatus: { $nin: ["paid", "expired"] },
      paymentDeadline: { $ne: null, $lte: now },
      status: { $in: ["pending", "confirmed"] },
    })
    .limit(20)
    .toArray();

  for (const appointment of overdue) {
    try {
      await expireAppointmentPayment(appointment._id, now);
    } catch (error) {
      console.error(
        "[payments] Failed to expire overdue appointment:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }
}

export async function processExpiredPayments(
  now = new Date(),
): Promise<{ processed: number; cancelled: number; paid: number }> {
  const overdue = await appointmentsCollection()
    .find({
      paymentStatus: { $nin: ["paid", "expired"] },
      paymentDeadline: { $ne: null, $lte: now },
      status: { $in: ["pending", "confirmed"] },
    })
    .sort({ paymentDeadline: 1 })
    .limit(100)
    .toArray();

  let processed = 0;
  let cancelled = 0;
  let paid = 0;

  for (const appointment of overdue) {
    processed += 1;
    try {
      const result = await expireAppointmentPayment(appointment._id, now);
      if (result.cancelled) cancelled += 1;
      if (result.paid) paid += 1;
    } catch (error) {
      console.error(
        "[payments] Expiry worker could not process an appointment:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }

  // Close leftover active sessions whose appointment is no longer active
  // (for example, cancelled while the Stripe API was unreachable).
  const staleTransactions = await transactionsCollection()
    .find({ active: true, status: "unpaid", paymentDeadline: { $lte: now } })
    .limit(100)
    .toArray();
  const handledAppointments = new Set<string>();
  for (const transaction of staleTransactions) {
    const appointmentKey = transaction.appointmentId.toHexString();
    if (handledAppointments.has(appointmentKey)) continue;
    handledAppointments.add(appointmentKey);
    const appointment = await appointmentsCollection().findOne({
      _id: transaction.appointmentId,
    });
    if (!appointment) {
      await markTransactionExpired(transaction._id, null, now);
      continue;
    }
    if (appointment.status !== "pending" && appointment.status !== "confirmed") {
      await expireActiveCheckoutForAppointment(appointment._id, now);
    }
  }

  return { processed, cancelled, paid };
}

export async function getPatientPaymentInfo(
  patientId: ObjectId,
  appointmentIdInput: string,
): Promise<AppointmentPaymentInfoDTO> {
  const appointmentId = toObjectId(appointmentIdInput, "Appointment not found.");
  let appointment = await appointmentsCollection().findOne({
    _id: appointmentId,
    patientId,
  });
  if (!appointment) {
    throw new ApiError(404, "Appointment not found.");
  }

  const now = new Date();
  if (
    appointment.paymentDeadline &&
    appointment.paymentDeadline.getTime() <= now.getTime() &&
    getAppointmentPaymentStatus(appointment) === "unpaid" &&
    (appointment.status === "pending" || appointment.status === "confirmed")
  ) {
    try {
      await expireAppointmentPayment(appointment._id, now);
    } catch (error) {
      console.error(
        "[payments] Failed to expire overdue appointment on read:",
        error instanceof Error ? error.message : "unknown error",
      );
    }
    appointment = await appointmentsCollection().findOne({
      _id: appointmentId,
      patientId,
    });
    if (!appointment) {
      throw new ApiError(404, "Appointment not found.");
    }
  }

  const [latestTransaction, activeTransaction] = await Promise.all([
    transactionsCollection().findOne(
      { appointmentId },
      { sort: { createdAt: -1, _id: -1 } },
    ),
    transactionsCollection().findOne({ appointmentId, active: true }),
  ]);

  const paymentStatus = getAppointmentPaymentStatus(appointment);
  const paymentDeadline = appointment.paymentDeadline ?? null;
  const paymentExpired =
    paymentStatus === "unpaid" &&
    paymentDeadline !== null &&
    paymentDeadline.getTime() <= now.getTime();

  return {
    appointmentId: appointment._id.toHexString(),
    appointmentCode: appointment.code,
    appointmentStatus: appointment.status,
    paymentStatus,
    paymentDeadline: paymentDeadline ? paymentDeadline.toISOString() : null,
    paidAt: appointment.paidAt ? appointment.paidAt.toISOString() : null,
    amount: appointment.consultationFee,
    currency: latestTransaction?.currency ?? PAYMENT_CURRENCY,
    canPay: isAppointmentPayable(appointment, now),
    paymentExpired,
    activeTransaction: activeTransaction
      ? toTransactionDTO(activeTransaction)
      : null,
    latestTransaction: latestTransaction
      ? toTransactionDTO(latestTransaction)
      : null,
    serverTime: now.toISOString(),
  };
}

export async function listPatientTransactions(
  patientId: ObjectId,
  query: PatientTransactionListQuery,
): Promise<{ transactions: TransactionDTO[]; pagination: PaginationMeta }> {
  const now = new Date();
  await expireOverduePaymentsForPatient(patientId, now);

  const filter: Filter<TransactionDocument> = { patientId };
  if (query.status !== "all") {
    filter.status = query.status;
  }
  if (query.appointmentId) {
    filter.appointmentId = new ObjectId(query.appointmentId);
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    transactionsCollection().countDocuments(filter),
    transactionsCollection()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  return {
    transactions: docs.map((doc) => toTransactionDTO(doc)),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getPatientTransaction(
  patientId: ObjectId,
  transactionIdInput: string,
): Promise<TransactionDTO> {
  const transactionId = toObjectId(transactionIdInput, "Transaction not found.");
  const transaction = await transactionsCollection().findOne({
    _id: transactionId,
    patientId,
  });
  if (!transaction) {
    throw new ApiError(404, "Transaction not found.");
  }
  return toTransactionDTO(transaction);
}

export async function getCheckoutSessionStatus(
  patientId: ObjectId,
  sessionId: string,
): Promise<CheckoutSessionResultDTO> {
  let transaction = await transactionsCollection().findOne({
    stripeCheckoutSessionId: sessionId,
    patientId,
  });
  if (!transaction) {
    throw new ApiError(404, "Payment session not found.");
  }

  const now = new Date();
  if (transaction.status !== "paid" && isStripeConfigured()) {
    try {
      const stripe = getStripe();
      let session = await stripe.checkout.sessions.retrieve(sessionId);
      if (isSessionPaid(session)) {
        await finalizeTransactionPaidFromSession(session, null);
      } else if (session.status === "expired") {
        await markTransactionExpired(transaction._id, null, now);
      } else if (
        transaction.paymentDeadline.getTime() <= now.getTime() &&
        transaction.status === "unpaid"
      ) {
        await expireAppointmentPayment(transaction.appointmentId, now);
      } else if (session.status === "open" && session.url && !transaction.checkoutUrl) {
        await transactionsCollection().updateOne(
          { _id: transaction._id },
          { $set: { checkoutUrl: session.url, updatedAt: now } },
        );
      }
    } catch (error) {
      if (error instanceof ApiError) {
        console.error(
          "[payments] Checkout status reconciliation skipped:",
          error.message,
        );
      } else {
        console.error(
          "[payments] Unable to reconcile checkout session status:",
          error instanceof Error ? error.message : "unknown error",
        );
      }
    }
  }

  transaction = await transactionsCollection().findOne({ _id: transaction._id });
  if (!transaction) {
    throw new ApiError(404, "Payment session not found.");
  }
  const appointment = await appointmentsCollection().findOne({
    _id: transaction.appointmentId,
    patientId,
  });
  if (!appointment) {
    throw new ApiError(404, "Appointment not found.");
  }

  return {
    sessionId,
    transaction: toTransactionDTO(transaction),
    appointment: toAppointmentPaymentSummary(appointment, transaction),
    serverTime: new Date().toISOString(),
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function getPatientReceiptHtml(
  patientId: ObjectId,
  transactionIdInput: string,
): Promise<{ filename: string; html: string }> {
  const transactionId = toObjectId(transactionIdInput, "Transaction not found.");
  const transaction = await transactionsCollection().findOne({
    _id: transactionId,
    patientId,
  });
  if (!transaction) {
    throw new ApiError(404, "Transaction not found.");
  }
  if (transaction.status !== "paid" || !transaction.paidAt) {
    throw new ApiError(
      409,
      "Receipts are only available for payments verified as successful by Stripe.",
    );
  }

  const user = await usersCollection().findOne({ _id: patientId });
  const patientName = user?.name ?? "CareSync Patient";
  const patientEmail = user?.email ?? "";
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: transaction.currency.toUpperCase(),
  }).format(transaction.amount);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>CareSync Payment Receipt ${escapeHtml(transaction.code)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 32px; }
  .card { max-width: 720px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 14px; padding: 32px; }
  h1 { color: #0f766e; margin: 0 0 4px; font-size: 22px; }
  .muted { color: #64748b; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin-top: 24px; }
  td { padding: 10px 0; border-bottom: 1px solid #e2e8f0; font-size: 14px; vertical-align: top; }
  td:first-child { color: #64748b; width: 38%; }
  td:last-child { font-weight: 600; text-align: right; word-break: break-word; }
  .total { font-size: 18px; color: #0f766e; }
  .badge { display: inline-block; margin-top: 18px; padding: 6px 12px; border-radius: 999px; background: #dcfce7; color: #166534; font-weight: 700; font-size: 12px; }
</style>
</head>
<body>
  <div class="card">
    <h1>CareSync Payment Receipt</h1>
    <p class="muted">Verified Stripe payment confirmation</p>
    <span class="badge">PAID</span>
    <table>
      <tr><td>Receipt number</td><td>${escapeHtml(transaction.code)}</td></tr>
      <tr><td>Transaction ID</td><td>${escapeHtml(transaction._id.toHexString())}</td></tr>
      <tr><td>Appointment reference</td><td>${escapeHtml(transaction.appointmentCode)}</td></tr>
      <tr><td>Patient</td><td>${escapeHtml(patientName)}${patientEmail ? ` (${escapeHtml(patientEmail)})` : ""}</td></tr>
      <tr><td>Provider</td><td>${escapeHtml(transaction.providerName)}</td></tr>
      <tr><td>Paid on</td><td>${escapeHtml(transaction.paidAt.toISOString())}</td></tr>
      <tr><td>Stripe Payment Intent</td><td>${escapeHtml(transaction.stripePaymentIntentId ?? "—")}</td></tr>
      <tr><td>Stripe Checkout Session</td><td>${escapeHtml(transaction.stripeCheckoutSessionId ?? "—")}</td></tr>
      <tr><td>Amount</td><td class="total">${escapeHtml(amount)} ${escapeHtml(transaction.currency.toUpperCase())}</td></tr>
    </table>
    <p class="muted" style="margin-top: 24px;">This receipt confirms a payment verified by Stripe's webhook or verified Stripe payment status. CareSync does not store card details.</p>
  </div>
</body>
</html>`;

  return {
    filename: `CareSync-Receipt-${transaction.code}.html`,
    html,
  };
}

export async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  const now = new Date();
  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (isSessionPaid(session)) {
        await finalizeTransactionPaidFromSession(session, event.id);
      } else {
        const transaction = await findTransactionForSession(session);
        if (transaction) {
          const paymentIntentId = extractPaymentIntentId(session);
          await transactionsCollection().updateOne(
            { _id: transaction._id, status: { $ne: "paid" } },
            {
              $set: {
                stripePaymentIntentId:
                  paymentIntentId ?? transaction.stripePaymentIntentId,
                stripeEventId: event.id,
                updatedAt: now,
              },
            },
          );
        }
      }
      break;
    }
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      await finalizeTransactionPaidFromSession(session, event.id);
      break;
    }
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const transaction = await findTransactionForSession(session);
      if (transaction) {
        await markTransactionFailed(
          transaction._id,
          "Payment failed or was declined by the payment method.",
          event.id,
          now,
        );
        await expireOpenSessionForFailedTransaction(transaction);
        const appointment = await appointmentsCollection().findOne({
          _id: transaction.appointmentId,
        });
        if (
          appointment?.paymentDeadline &&
          appointment.paymentDeadline.getTime() <= now.getTime()
        ) {
          try {
            await expireAppointmentPayment(appointment._id, now);
          } catch (error) {
            console.error(
              "[payments] Failed to expire appointment after async payment failure:",
              error instanceof Error ? error.message : "unknown error",
            );
          }
        }
      }
      break;
    }
    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session;
      const transaction = await findTransactionForSession(session);
      if (transaction) {
        await markTransactionExpired(transaction._id, event.id, now);
        const appointment = await appointmentsCollection().findOne({
          _id: transaction.appointmentId,
        });
        if (
          appointment?.paymentDeadline &&
          appointment.paymentDeadline.getTime() <= now.getTime()
        ) {
          try {
            await expireAppointmentPayment(appointment._id, now);
          } catch (error) {
            console.error(
              "[payments] Failed to expire appointment after session expiry:",
              error instanceof Error ? error.message : "unknown error",
            );
          }
        }
      }
      break;
    }
    case "payment_intent.payment_failed": {
      const paymentIntent = event.data.object as Stripe.PaymentIntent;
      const metadataTransactionId = paymentIntent.metadata?.transactionId;
      let transaction: TransactionDocument | null = null;
      if (metadataTransactionId && isObjectIdString(metadataTransactionId)) {
        transaction = await transactionsCollection().findOne({
          _id: new ObjectId(metadataTransactionId),
        });
      }
      if (!transaction) {
        transaction = await transactionsCollection().findOne({
          stripePaymentIntentId: paymentIntent.id,
        });
      }
      if (
        transaction?.stripePaymentIntentId &&
        transaction.stripePaymentIntentId !== paymentIntent.id
      ) {
        transaction = null;
      }
      if (transaction) {
        await markTransactionFailed(
          transaction._id,
          "Payment failed or was declined by the payment method.",
          event.id,
          now,
        );
        await expireOpenSessionForFailedTransaction(transaction);
        const appointment = await appointmentsCollection().findOne({
          _id: transaction.appointmentId,
        });
        if (
          appointment?.paymentDeadline &&
          appointment.paymentDeadline.getTime() <= now.getTime()
        ) {
          try {
            await expireAppointmentPayment(appointment._id, now);
          } catch (error) {
            console.error(
              "[payments] Failed to expire appointment after payment failure:",
              error instanceof Error ? error.message : "unknown error",
            );
          }
        }
      }
      break;
    }
    default:
      break;
  }
}

export async function recordStripeEvent(event: Stripe.Event): Promise<boolean> {
  const now = new Date();
  try {
    await stripeEventsCollection().insertOne({
      _id: new ObjectId(),
      eventId: event.id,
      type: event.type,
      processedAt: now,
      createdAt: now,
    });
    return true;
  } catch (error) {
    if (isDuplicateKeyError(error)) return false;
    throw error;
  }
}

export async function removeStripeEventRecord(eventId: string): Promise<void> {
  await stripeEventsCollection().deleteOne({ eventId });
}

async function getPatientMap(
  ids: ObjectId[],
): Promise<Map<string, TransactionPatientDTO>> {
  const uniqueIds = Array.from(
    new Map(ids.map((id) => [id.toHexString(), id])).values(),
  );
  if (uniqueIds.length === 0) return new Map();
  const users = await usersCollection()
    .find({ _id: { $in: uniqueIds } })
    .toArray();
  const map = new Map<string, TransactionPatientDTO>();
  for (const user of users) {
    const id = typeof user._id === "string" ? user._id : user._id.toHexString();
    map.set(id, { id, name: user.name, email: user.email });
  }
  return map;
}

export async function listAdminTransactions(
  query: AdminTransactionListQuery,
): Promise<{ transactions: TransactionDTO[]; pagination: PaginationMeta }> {
  if (query.from && query.to && query.from > query.to) {
    throw new ApiError(400, "The start date must be on or before the end date.");
  }

  const filter: Filter<TransactionDocument> = {};
  if (query.status !== "all") {
    filter.status = query.status;
  }
  if (query.appointmentId) {
    filter.appointmentId = new ObjectId(query.appointmentId);
  }
  if (query.patientId) {
    filter.patientId = new ObjectId(query.patientId);
  }
  if (query.providerId) {
    filter.providerId = new ObjectId(query.providerId);
  }
  if (query.from || query.to) {
    const range: { $gte?: Date; $lte?: Date } = {};
    if (query.from) range.$gte = new Date(`${query.from}T00:00:00.000Z`);
    if (query.to) range.$lte = new Date(`${query.to}T23:59:59.999Z`);
    filter.createdAt = range;
  }
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), "i");
    const or: Filter<TransactionDocument>[] = [
      { code: pattern },
      { appointmentCode: pattern },
      { stripeCheckoutSessionId: pattern },
      { stripePaymentIntentId: pattern },
    ];
    if (isObjectIdString(query.q.trim())) {
      or.push({ _id: new ObjectId(query.q.trim()) });
    }
    filter.$or = or;
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    transactionsCollection().countDocuments(filter),
    transactionsCollection()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);
  const patientMap = await getPatientMap(docs.map((doc) => doc.patientId));
  return {
    transactions: docs.map((doc) =>
      toTransactionDTO(
        doc,
        patientMap.get(doc.patientId.toHexString()) ?? null,
      ),
    ),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getAdminTransaction(
  transactionIdInput: string,
): Promise<TransactionDTO> {
  const transactionId = toObjectId(transactionIdInput, "Transaction not found.");
  const transaction = await transactionsCollection().findOne({
    _id: transactionId,
  });
  if (!transaction) {
    throw new ApiError(404, "Transaction not found.");
  }
  const patientMap = await getPatientMap([transaction.patientId]);
  return toTransactionDTO(
    transaction,
    patientMap.get(transaction.patientId.toHexString()) ?? null,
  );
}

export function getStripeWebhookSecret(): string | null {
  return env.STRIPE_WEBHOOK_SECRET ?? null;
}
