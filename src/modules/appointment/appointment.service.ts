import { randomBytes } from "node:crypto";
import {
  ObjectId,
  type Filter,
  type Sort,
  type UpdateFilter,
} from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { escapeRegex } from "../../utils/pagination.js";
import { buildPaginationMeta, type PaginationMeta } from "../../utils/pagination.js";
import { isObjectIdString, toObjectId } from "../../utils/objectId.js";
import { departmentsCollection } from "../department/department.model.js";
import { providersCollection } from "../provider/provider.model.js";
import { usersCollection } from "../user/user.service.js";
import type { UserDocument } from "../user/user.interface.js";
import { getOwnEligibleProvider } from "../slot/slot.service.js";
import { slotsCollection } from "../slot/slot.model.js";
import type { SlotDocument } from "../slot/slot.interface.js";
import {
  expireActiveCheckoutForAppointment,
  expireOverduePaymentsForPatient,
} from "../payment/payment.service.js";
import { PAYMENT_CURRENCY } from "../../lib/stripe.js";
import { appointmentsCollection } from "./appointment.model.js";
import {
  buildPatientCancellationFilter,
  canPatientCancelAppointment,
} from "./appointment.cancellation.js";
import {
  buildConfirmedAppointmentConflictFilter,
  CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE,
  isConfirmedAppointmentSlotDuplicateKeyError,
} from "./appointment.conflict.js";
import { releaseSlotForAppointment } from "./appointment.slot.js";
import type {
  AppointmentDTO,
  AppointmentDocument,
  AppointmentPatientSummaryDTO,
  AppointmentPrescriptionLinkDTO,
  AppointmentReviewLinkDTO,
  AppointmentStatus,
  AppointmentStatusEvent,
  AppointmentMedicalContextDTO,
} from "./appointment.interface.js";
import { prescriptionsCollection } from "../prescription/prescription.model.js";
import { reviewsCollection } from "../review/review.model.js";
import type {
  AdminAppointmentListQuery,
  CancelAppointmentInput,
  OperatorAppointmentListQuery,
  OperatorAppointmentStatusInput,
  PatientAppointmentListQuery,
} from "./appointment.validation.js";

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending: "pending",
  confirmed: "confirmed",
  "in-progress": "in progress",
  completed: "completed",
  cancelled: "cancelled",
  "no-show": "no-show",
};

const OPERATOR_TRANSITIONS: Record<
  Exclude<OperatorAppointmentStatusInput["status"], never>,
  AppointmentStatus[]
> = {
  confirmed: ["pending"],
  "in-progress": ["pending", "confirmed"],
  completed: ["in-progress"],
  cancelled: ["pending", "confirmed"],
  "no-show": ["pending", "confirmed"],
};

const OPERATOR_DEFAULT_NOTES: Record<OperatorAppointmentStatusInput["status"], string> = {
  confirmed: "Appointment confirmed by provider",
  "in-progress": "Patient checked in; consultation started",
  completed: "Consultation completed",
  cancelled: "Cancelled by provider",
  "no-show": "Patient did not attend",
};

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function generateAppointmentCode(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const random = randomBytes(4).toString("hex").toUpperCase();
  return `CS-${year}${month}${day}-${random}`;
}

function toPatientSummary(user: UserDocument): AppointmentPatientSummaryDTO {
  const id = typeof user._id === "string" ? user._id : user._id.toHexString();
  return {
    id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    phone: user.phone ?? null,
    bio: user.bio ?? null,
  };
}

async function getPatientMap(
  ids: ObjectId[],
): Promise<Map<string, AppointmentPatientSummaryDTO>> {
  const uniqueIds = Array.from(
    new Map(ids.map((id) => [id.toHexString(), id])).values(),
  );
  if (uniqueIds.length === 0) return new Map();

  const users = await usersCollection()
    .find({ _id: { $in: uniqueIds } })
    .toArray();
  const map = new Map<string, AppointmentPatientSummaryDTO>();
  for (const user of users) {
    const summary = toPatientSummary(user);
    map.set(summary.id, summary);
  }
  return map;
}

interface AppointmentLinkMaps {
  prescriptions: Map<string, AppointmentPrescriptionLinkDTO>;
  reviews: Map<string, AppointmentReviewLinkDTO>;
}

const EMPTY_LINK_MAPS: AppointmentLinkMaps = {
  prescriptions: new Map(),
  reviews: new Map(),
};

async function getAppointmentLinkMaps(ids: ObjectId[]): Promise<AppointmentLinkMaps> {
  const uniqueIds = Array.from(
    new Map(ids.map((id) => [id.toHexString(), id])).values(),
  );
  if (uniqueIds.length === 0) return EMPTY_LINK_MAPS;

  const [prescriptions, reviews] = await Promise.all([
    prescriptionsCollection()
      .find(
        { appointmentId: { $in: uniqueIds } },
        { projection: { appointmentId: 1, issuedAt: 1 } },
      )
      .toArray(),
    reviewsCollection()
      .find(
        { appointmentId: { $in: uniqueIds } },
        { projection: { appointmentId: 1, rating: 1, isVisible: 1 } },
      )
      .toArray(),
  ]);

  const prescriptionMap = new Map<string, AppointmentPrescriptionLinkDTO>();
  for (const prescription of prescriptions) {
    prescriptionMap.set(prescription.appointmentId.toHexString(), {
      id: prescription._id.toHexString(),
      issuedAt: prescription.issuedAt.toISOString(),
    });
  }
  const reviewMap = new Map<string, AppointmentReviewLinkDTO>();
  for (const review of reviews) {
    reviewMap.set(review.appointmentId.toHexString(), {
      id: review._id.toHexString(),
      rating: review.rating,
      isVisible: review.isVisible,
    });
  }
  return { prescriptions: prescriptionMap, reviews: reviewMap };
}

function toAppointmentDTO(
  doc: AppointmentDocument,
  now: Date,
  patient?: AppointmentPatientSummaryDTO | null,
  links: AppointmentLinkMaps = EMPTY_LINK_MAPS,
): AppointmentDTO {
  const canCancel = canPatientCancelAppointment(doc.status, doc.startAt, now);
  const paymentStatus = doc.paymentStatus ?? "unpaid";
  const paymentDeadline = doc.paymentDeadline ?? null;
  const paymentExpired =
    paymentStatus === "unpaid" &&
    paymentDeadline !== null &&
    paymentDeadline.getTime() <= now.getTime();
  const canPay =
    paymentStatus === "unpaid" &&
    (doc.status === "pending" || doc.status === "confirmed") &&
    doc.startAt.getTime() > now.getTime() &&
    !paymentExpired;
  const dto: AppointmentDTO = {
    id: doc._id.toHexString(),
    code: doc.code,
    status: doc.status,
    symptoms: doc.symptoms ?? null,
    provider: {
      id: doc.providerId.toHexString(),
      name: doc.providerName,
      slug: doc.providerSlug,
      providerType: doc.providerType,
      image: doc.providerImage ?? null,
    },
    department:
      doc.departmentId && doc.departmentName
        ? { id: doc.departmentId.toHexString(), name: doc.departmentName }
        : null,
    clinic:
      doc.clinicId && doc.clinicName
        ? { id: doc.clinicId.toHexString(), name: doc.clinicName }
        : null,
    date: doc.date,
    startTime: doc.startTime,
    endTime: doc.endTime,
    mode: doc.mode,
    consultationFee: doc.consultationFee,
    paymentStatus,
    paymentCurrency: PAYMENT_CURRENCY,
    paymentDeadline: paymentDeadline ? paymentDeadline.toISOString() : null,
    paidAt: doc.paidAt ? doc.paidAt.toISOString() : null,
    canPay,
    paymentExpired,
    latestTransactionId: doc.latestTransactionId
      ? doc.latestTransactionId.toHexString()
      : null,
    cancelledAt: doc.cancelledAt ? doc.cancelledAt.toISOString() : null,
    cancelledBy: doc.cancelledBy ?? null,
    cancellationReason: doc.cancellationReason ?? null,
    statusHistory: (doc.statusHistory ?? []).map((event) => ({
      status: event.status,
      changedAt: event.changedAt.toISOString(),
      note: event.note ?? null,
    })),
    prescription: links.prescriptions.get(doc._id.toHexString()) ?? null,
    review: links.reviews.get(doc._id.toHexString()) ?? null,
    canCancel,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
  if (patient !== undefined) {
    dto.patient = patient;
  }
  return dto;
}

async function toAppointmentDTOWithLinks(
  doc: AppointmentDocument,
  now: Date,
  patient?: AppointmentPatientSummaryDTO | null,
): Promise<AppointmentDTO> {
  const links = await getAppointmentLinkMaps([doc._id]);
  return toAppointmentDTO(doc, now, patient, links);
}

async function toAppointmentDTOList(
  docs: AppointmentDocument[],
  now: Date,
  patientMap?: Map<string, AppointmentPatientSummaryDTO>,
): Promise<AppointmentDTO[]> {
  const links = await getAppointmentLinkMaps(docs.map((doc) => doc._id));
  return docs.map((doc) =>
    toAppointmentDTO(
      doc,
      now,
      patientMap ? patientMap.get(doc.patientId.toHexString()) ?? null : undefined,
      links,
    ),
  );
}

function applyScopeFilter(
  filter: Filter<AppointmentDocument>,
  scope: "upcoming" | "past" | "all",
  now: Date,
): void {
  if (scope === "upcoming") {
    filter.startAt = { $gt: now };
  } else if (scope === "past") {
    filter.startAt = { $lte: now };
  }
}

function getScopeSort(scope: "upcoming" | "past" | "all"): Sort {
  if (scope === "upcoming") {
    return { startAt: 1, createdAt: 1, _id: 1 };
  }
  return { startAt: -1, createdAt: -1, _id: 1 };
}

async function resolveUserIdsByPattern(pattern: RegExp): Promise<ObjectId[]> {
  const users = await usersCollection()
    .find(
      { $or: [{ name: pattern }, { email: pattern }] },
      { projection: { _id: 1 } },
    )
    .toArray();
  const ids: ObjectId[] = [];
  for (const user of users) {
    if (typeof user._id === "string") {
      if (isObjectIdString(user._id)) ids.push(new ObjectId(user._id));
    } else {
      ids.push(user._id);
    }
  }
  return ids;
}

export type AppointmentBookingBase = Omit<
  AppointmentDocument,
  | "_id"
  | "code"
  | "status"
  | "statusHistory"
  | "paymentStatus"
  | "paymentDeadline"
  | "paidAt"
  | "latestTransactionId"
  | "cancelledAt"
  | "cancelledBy"
  | "cancellationReason"
>;

async function assertNoConfirmedAppointmentConflict(
  providerId: ObjectId,
  date: string,
  startTime: string,
  excludeAppointmentId?: ObjectId,
): Promise<void> {
  const existing = await appointmentsCollection().findOne(
    buildConfirmedAppointmentConflictFilter(
      providerId,
      date,
      startTime,
      excludeAppointmentId,
    ),
    { projection: { _id: 1 } },
  );
  if (existing) {
    throw new ApiError(409, CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE);
  }
}

export async function rollbackClaimedSlot(
  slotId: ObjectId,
  appointmentId: ObjectId,
): Promise<void> {
  await slotsCollection().updateOne(
    { _id: slotId, appointmentId, status: "booked" },
    {
      $set: {
        status: "available",
        appointmentId: null,
        updatedAt: new Date(),
      },
    },
  );
}

export async function claimSlotAndInsertAppointment(
  slot: SlotDocument,
  base: AppointmentBookingBase,
  patientId: ObjectId,
  now: Date,
): Promise<AppointmentDocument> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const appointmentId = new ObjectId();
    const claimed = await slotsCollection().findOneAndUpdate(
      {
        _id: slot._id,
        status: "available",
        appointmentId: null,
        startAt: { $gt: now },
      },
      {
        $set: {
          status: "booked",
          appointmentId,
          updatedAt: now,
        },
      },
      { returnDocument: "after" },
    );

    if (!claimed) {
      throw new ApiError(409, "This slot is no longer available.");
    }

    // Authoritative confirmed-appointment collision check after claiming the
    // slot and before persisting the appointment.
    try {
      await assertNoConfirmedAppointmentConflict(
        base.providerId,
        base.date,
        base.startTime,
      );
    } catch (error) {
      await rollbackClaimedSlot(slot._id, appointmentId);
      throw error;
    }

    const doc: AppointmentDocument = {
      ...base,
      _id: appointmentId,
      code: generateAppointmentCode(now),
      status: "pending",
      paymentStatus: "unpaid",
      paymentDeadline: null,
      paidAt: null,
      latestTransactionId: null,
      cancelledAt: null,
      cancelledBy: null,
      cancellationReason: null,
      statusHistory: [
        {
          status: "pending",
          changedAt: now,
          changedBy: patientId,
          note: "Appointment booked",
        },
      ],
    };

    try {
      await appointmentsCollection().insertOne(doc);
      return doc;
    } catch (error) {
      await rollbackClaimedSlot(slot._id, appointmentId);
      if (isConfirmedAppointmentSlotDuplicateKeyError(error)) {
        throw new ApiError(409, CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE);
      }
      if (isDuplicateKeyError(error)) {
        // Retry with a fresh appointment code; the slot claim was rolled back.
        continue;
      }
      throw error;
    }
  }
  throw new ApiError(
    500,
    "Unable to generate a unique appointment code. Please try again.",
  );
}

export async function bookAppointment(
  patientId: ObjectId,
  slotId: string,
  symptoms: string,
): Promise<AppointmentDTO> {
  const normalizedSymptoms =
    typeof symptoms === "string" ? symptoms.trim() : "";
  if (!normalizedSymptoms) {
    throw new ApiError(400, "Symptoms or reason for visit is required.");
  }

  const slotObjectId = toObjectId(slotId, "Selected slot was not found.");
  const slot = await slotsCollection().findOne({ _id: slotObjectId });
  if (!slot) {
    throw new ApiError(404, "Selected slot was not found.");
  }

  const provider = await providersCollection().findOne({ _id: slot.providerId });
  if (!provider) {
    throw new ApiError(404, "The provider for this slot was not found.");
  }
  if (provider.verificationStatus !== "approved" || !provider.isActive) {
    throw new ApiError(
      409,
      "This provider is not currently accepting appointments.",
    );
  }
  if (!provider.consultationModes.includes(slot.mode)) {
    throw new ApiError(
      409,
      "This consultation mode is no longer offered by the provider.",
    );
  }

  const now = new Date();
  if (slot.status !== "available" || slot.appointmentId) {
    throw new ApiError(409, "This slot is no longer available.");
  }
  if (slot.startAt.getTime() <= now.getTime()) {
    throw new ApiError(409, "This slot is no longer available.");
  }

  // Fast confirmed-appointment conflict check before attempting to claim the
  // slot. Slot-derived provider/date/time are used; client input is never trusted.
  await assertNoConfirmedAppointmentConflict(
    slot.providerId,
    slot.date,
    slot.startTime,
  );

  const primaryDepartmentId = provider.departmentIds[0];
  const [department, clinic] = await Promise.all([
    primaryDepartmentId
      ? departmentsCollection().findOne({ _id: primaryDepartmentId })
      : Promise.resolve(null),
    slot.clinicId
      ? providersCollection().findOne({ _id: slot.clinicId })
      : Promise.resolve(null),
  ]);

  const base: AppointmentBookingBase = {
    slotId: slot._id,
    symptoms: normalizedSymptoms,
    patientId,
    providerId: provider._id,
    providerOwnerId: provider.ownerId,
    providerName: provider.name,
    providerSlug: provider.slug,
    providerType: provider.providerType,
    providerImage: provider.image ?? null,
    departmentId: department ? department._id : null,
    departmentName: department ? department.name : null,
    clinicId: clinic && slot.clinicId ? slot.clinicId : null,
    clinicName: clinic ? clinic.name : null,
    date: slot.date,
    startTime: slot.startTime,
    endTime: slot.endTime,
    startAt: slot.startAt,
    endAt: slot.endAt,
    mode: slot.mode,
    consultationFee: slot.consultationFee,
    createdAt: now,
    updatedAt: now,
  };

  const doc = await claimSlotAndInsertAppointment(slot, base, patientId, now);
  return toAppointmentDTOWithLinks(doc, now);
}

export async function listPatientAppointments(
  patientId: ObjectId,
  query: PatientAppointmentListQuery,
): Promise<{ appointments: AppointmentDTO[]; pagination: PaginationMeta }> {
  const now = new Date();
  await expireOverduePaymentsForPatient(patientId, now);
  const filter: Filter<AppointmentDocument> = { patientId };
  applyScopeFilter(filter, query.scope, now);
  if (query.status !== "all") {
    filter.status = query.status;
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    appointmentsCollection().countDocuments(filter),
    appointmentsCollection()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  return {
    appointments: await toAppointmentDTOList(docs, now),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getPatientAppointment(
  patientId: ObjectId,
  appointmentId: string,
): Promise<AppointmentDTO> {
  const objectId = toObjectId(appointmentId, "Appointment not found.");
  const now = new Date();
  await expireOverduePaymentsForPatient(patientId, now);
  const doc = await appointmentsCollection().findOne({
    _id: objectId,
    patientId,
  });
  if (!doc) {
    throw new ApiError(404, "Appointment not found.");
  }
  return toAppointmentDTOWithLinks(doc, now);
}

export async function cancelPatientAppointment(
  patientId: ObjectId,
  appointmentId: string,
  input: CancelAppointmentInput,
): Promise<AppointmentDTO> {
  const objectId = toObjectId(appointmentId, "Appointment not found.");
  const existing = await appointmentsCollection().findOne({
    _id: objectId,
    patientId,
  });
  if (!existing) {
    throw new ApiError(404, "Appointment not found.");
  }

  const now = new Date();
  if (existing.status === "cancelled") {
    throw new ApiError(400, "This appointment is already cancelled.");
  }
  if (existing.status === "completed") {
    throw new ApiError(400, "Completed appointments cannot be cancelled.");
  }
  if (existing.status === "in-progress") {
    throw new ApiError(400, "Appointments in progress cannot be cancelled.");
  }
  if (existing.status === "no-show") {
    throw new ApiError(400, "No-show appointments cannot be cancelled.");
  }
  if (existing.status !== "pending") {
    throw new ApiError(400, "Only pending appointments can be cancelled.");
  }
  if (existing.startAt.getTime() <= now.getTime()) {
    throw new ApiError(400, "Past appointments cannot be cancelled.");
  }

  const reason = input.reason?.trim() || null;
  const historyEvent: AppointmentStatusEvent = {
    status: "cancelled",
    changedAt: now,
    changedBy: patientId,
    note: reason ?? "Cancelled by patient",
  };
  const updated = await appointmentsCollection().findOneAndUpdate(
    buildPatientCancellationFilter(objectId, patientId, now),
    {
      $set: {
        status: "cancelled",
        cancelledAt: now,
        cancelledBy: "patient",
        cancellationReason: reason,
        updatedAt: now,
      },
      $push: { statusHistory: historyEvent },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(409, "Appointment status changed. Refresh and try again.");
  }

  await releaseSlotForAppointment(updated, now);
  await expireActiveCheckoutForAppointment(updated._id, now);
  return toAppointmentDTOWithLinks(updated, now);
}

export async function listOperatorAppointments(
  ownerId: ObjectId,
  query: OperatorAppointmentListQuery,
): Promise<{ appointments: AppointmentDTO[]; pagination: PaginationMeta }> {
  const provider = await getOwnEligibleProvider(ownerId);
  const now = new Date();
  const filter: Filter<AppointmentDocument> = { providerId: provider._id };
  applyScopeFilter(filter, query.scope, now);
  if (query.status !== "all") {
    filter.status = query.status;
  }
  if (query.date) {
    filter.date = query.date;
  }
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), "i");
    const patientIds = await usersCollection()
      .find({ name: pattern }, { projection: { _id: 1 } })
      .toArray();
    const objectIds = patientIds
      .map((user) =>
        typeof user._id === "string"
          ? isObjectIdString(user._id)
            ? new ObjectId(user._id)
            : null
          : user._id,
      )
      .filter((id): id is ObjectId => Boolean(id));
    filter.$or = [
      { code: pattern },
      ...(objectIds.length > 0 ? [{ patientId: { $in: objectIds } }] : []),
    ];
  }

  const sort = getScopeSort(query.scope);
  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    appointmentsCollection().countDocuments(filter),
    appointmentsCollection()
      .find(filter)
      .sort(sort)
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  const patientMap = await getPatientMap(docs.map((doc) => doc.patientId));
  return {
    appointments: await toAppointmentDTOList(docs, now, patientMap),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getOperatorAppointment(
  ownerId: ObjectId,
  appointmentId: string,
): Promise<AppointmentDTO> {
  const provider = await getOwnEligibleProvider(ownerId);
  const objectId = toObjectId(appointmentId, "Appointment not found.");
  const doc = await appointmentsCollection().findOne({
    _id: objectId,
    providerId: provider._id,
  });
  if (!doc) {
    throw new ApiError(404, "Appointment not found.");
  }
  const patientMap = await getPatientMap([doc.patientId]);
  return toAppointmentDTOWithLinks(
    doc,
    new Date(),
    patientMap.get(doc.patientId.toHexString()) ?? null,
  );
}

export function buildAuthorizedMedicalContextFilter(
  providerId: ObjectId,
  appointmentId: ObjectId,
) {
  return { _id: appointmentId, providerId };
}

export async function getOperatorAppointmentMedicalContext(
  ownerId: ObjectId,
  appointmentId: string,
): Promise<AppointmentMedicalContextDTO> {
  const provider = await getOwnEligibleProvider(ownerId);
  const objectId = toObjectId(appointmentId, "Appointment not found.");
  const appointment = await appointmentsCollection().findOne(
    buildAuthorizedMedicalContextFilter(provider._id, objectId),
  );
  if (!appointment) {
    throw new ApiError(404, "Appointment not found.");
  }

  const [patient, symptomAppointments, prescriptions] = await Promise.all([
    usersCollection().findOne({
      _id: appointment.patientId,
      role: "user",
    }),
    appointmentsCollection()
      .find({
        _id: { $ne: appointment._id },
        patientId: appointment.patientId,
        providerId: provider._id,
        symptoms: { $type: "string" },
      })
      .sort({ startAt: -1, _id: -1 })
      .limit(20)
      .toArray(),
    prescriptionsCollection()
      .find({
        patientId: appointment.patientId,
        doctorId: provider._id,
      })
      .sort({ issuedAt: -1, _id: -1 })
      .limit(20)
      .toArray(),
  ]);

  return {
    patient: patient ? toPatientSummary(patient) : null,
    currentSymptoms: appointment.symptoms?.trim() || null,
    medicalHistory: patient?.medicalHistory?.trim() || null,
    symptomLogs: symptomAppointments
      .filter((item) => typeof item.symptoms === "string" && item.symptoms.trim())
      .map((item) => ({
        appointmentId: item._id.toHexString(),
        appointmentCode: item.code,
        date: item.date,
        symptoms: item.symptoms?.trim() || "",
      })),
    prescriptionHistory: prescriptions.map((prescription) => ({
      id: prescription._id.toHexString(),
      appointmentId: prescription.appointmentId.toHexString(),
      appointmentCode: prescription.appointmentCode,
      issuedAt: prescription.issuedAt.toISOString(),
      diagnosis: prescription.diagnosis,
      consultationNotes: prescription.consultationNotes ?? "",
      advice: prescription.advice ?? "",
      followUpDate: prescription.followUpDate ?? null,
      medicines: prescription.medicines,
    })),
  };
}

export async function updateOperatorAppointmentStatus(
  ownerId: ObjectId,
  operatorId: ObjectId,
  appointmentId: string,
  input: OperatorAppointmentStatusInput,
): Promise<AppointmentDTO> {
  const provider = await getOwnEligibleProvider(ownerId);
  const objectId = toObjectId(appointmentId, "Appointment not found.");
  const existing = await appointmentsCollection().findOne({
    _id: objectId,
    providerId: provider._id,
  });
  if (!existing) {
    throw new ApiError(404, "Appointment not found.");
  }

  const target = input.status;
  const allowedFrom = OPERATOR_TRANSITIONS[target];
  if (!allowedFrom.includes(existing.status)) {
    if (existing.status === target) {
      throw new ApiError(
        400,
        `This appointment is already ${STATUS_LABELS[target]}.`,
      );
    }
    throw new ApiError(
      400,
      `Invalid status transition from ${STATUS_LABELS[existing.status]} to ${STATUS_LABELS[target]}.`,
    );
  }

  if (target === "confirmed") {
    await assertNoConfirmedAppointmentConflict(
      existing.providerId,
      existing.date,
      existing.startTime,
      existing._id,
    );
  }

  const now = new Date();
  const trimmedNote = input.note?.trim();
  const note = trimmedNote || OPERATOR_DEFAULT_NOTES[target];
  const historyEvent: AppointmentStatusEvent = {
    status: target,
    changedAt: now,
    changedBy: operatorId,
    note,
  };

  const updates: Partial<AppointmentDocument> = {
    status: target,
    updatedAt: now,
  };
  if (target === "cancelled") {
    updates.cancelledAt = now;
    updates.cancelledBy = "operator";
    updates.cancellationReason = trimmedNote || null;
  }

  const update: UpdateFilter<AppointmentDocument> = {
    $set: updates,
    $push: { statusHistory: historyEvent },
  };

  let updated: AppointmentDocument | null;
  try {
    updated = await appointmentsCollection().findOneAndUpdate(
      {
        _id: objectId,
        providerId: provider._id,
        status: { $in: allowedFrom },
      },
      update,
      { returnDocument: "after" },
    );
  } catch (error) {
    if (isConfirmedAppointmentSlotDuplicateKeyError(error)) {
      throw new ApiError(409, CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE);
    }
    throw error;
  }
  if (!updated) {
    throw new ApiError(409, "Appointment status changed. Refresh and try again.");
  }

  if (target === "cancelled") {
    await releaseSlotForAppointment(updated, now);
  }
  if (
    target === "cancelled" ||
    target === "no-show" ||
    target === "completed"
  ) {
    await expireActiveCheckoutForAppointment(updated._id, now);
  }

  const patientMap = await getPatientMap([updated.patientId]);
  return toAppointmentDTOWithLinks(
    updated,
    now,
    patientMap.get(updated.patientId.toHexString()) ?? null,
  );
}

export async function listAdminAppointments(
  query: AdminAppointmentListQuery,
): Promise<{ appointments: AppointmentDTO[]; pagination: PaginationMeta }> {
  const now = new Date();
  const filter: Filter<AppointmentDocument> = {};
  if (query.status !== "all") {
    filter.status = query.status;
  }
  if (query.providerId) {
    filter.providerId = new ObjectId(query.providerId);
  }
  if (query.date) {
    filter.date = query.date;
  }
  if (query.provider) {
    filter.providerName = new RegExp(escapeRegex(query.provider.trim()), "i");
  }

  if (query.patientId) {
    filter.patientId = new ObjectId(query.patientId);
  }
  if (query.patient) {
    const pattern = new RegExp(escapeRegex(query.patient.trim()), "i");
    const matchedIds = await resolveUserIdsByPattern(pattern);
    if (query.patientId) {
      const requested = new ObjectId(query.patientId);
      const matches = matchedIds.some((id) => id.equals(requested));
      if (!matches) {
        return {
          appointments: [],
          pagination: buildPaginationMeta(0, query.page, query.pageSize),
        };
      }
    } else {
      if (matchedIds.length === 0) {
        return {
          appointments: [],
          pagination: buildPaginationMeta(0, query.page, query.pageSize),
        };
      }
      filter.patientId = { $in: matchedIds };
    }
  }

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), "i");
    const patientIds = await resolveUserIdsByPattern(pattern);
    const providerDocs = await providersCollection()
      .find({ name: pattern }, { projection: { _id: 1 } })
      .toArray();
    const providerIds = providerDocs.map((provider) => provider._id);
    filter.$or = [
      { code: pattern },
      ...(patientIds.length > 0 ? [{ patientId: { $in: patientIds } }] : []),
      ...(providerIds.length > 0 ? [{ providerId: { $in: providerIds } }] : []),
    ];
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    appointmentsCollection().countDocuments(filter),
    appointmentsCollection()
      .find(filter)
      .sort({ startAt: -1, createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  const patientMap = await getPatientMap(docs.map((doc) => doc.patientId));
  return {
    appointments: await toAppointmentDTOList(docs, now, patientMap),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getAdminAppointment(
  appointmentId: string,
): Promise<AppointmentDTO> {
  const objectId = toObjectId(appointmentId, "Appointment not found.");
  const doc = await appointmentsCollection().findOne({ _id: objectId });
  if (!doc) {
    throw new ApiError(404, "Appointment not found.");
  }
  const patientMap = await getPatientMap([doc.patientId]);
  return toAppointmentDTOWithLinks(
    doc,
    new Date(),
    patientMap.get(doc.patientId.toHexString()) ?? null,
  );
}
