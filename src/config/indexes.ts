import type { Filter, ObjectId } from "mongodb";
import { appointmentsCollection } from "../modules/appointment/appointment.model.js";
import type { AppointmentDocument } from "../modules/appointment/appointment.interface.js";
import { CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME } from "../modules/appointment/appointment.conflict.js";
import { departmentsCollection } from "../modules/department/department.model.js";
import {
  stripeEventsCollection,
  transactionsCollection,
} from "../modules/payment/payment.model.js";
import { providersCollection } from "../modules/provider/provider.model.js";
import { prescriptionsCollection } from "../modules/prescription/prescription.model.js";
import { reviewsCollection } from "../modules/review/review.model.js";
import { slotsCollection } from "../modules/slot/slot.model.js";
import { supportTicketsCollection } from "../modules/support/support.model.js";

export interface DuplicateConfirmedAppointmentGroup {
  providerId: string | null;
  date: string | null;
  startTime: string | null;
  count: number;
  appointmentIds: string[];
}

export interface ConfirmedAppointmentIndexAudit {
  duplicateConfirmedAppointments: DuplicateConfirmedAppointmentGroup[];
  missingRequiredFields: number;
}

/**
 * Read-only preflight for the confirmed-appointment partial unique index.
 * It reports conflicts without deleting, modifying or repairing any records.
 */
export async function auditConfirmedAppointmentIndexSafety(): Promise<ConfirmedAppointmentIndexAudit> {
  const [duplicates, missingRequiredFields] = await Promise.all([
    appointmentsCollection()
      .aggregate<{
        _id: {
          providerId?: ObjectId | null;
          date?: string | null;
          startTime?: string | null;
        };
        count: number;
        appointmentIds: ObjectId[];
      }>([
        { $match: { status: "confirmed" } },
        {
          $group: {
            _id: {
              providerId: "$providerId",
              date: "$date",
              startTime: "$startTime",
            },
            count: { $sum: 1 },
            appointmentIds: { $push: "$_id" },
          },
        },
        { $match: { count: { $gt: 1 } } },
      ])
      .toArray(),
    appointmentsCollection().countDocuments({
      status: "confirmed",
      $or: [
        { providerId: { $exists: false } },
        { providerId: { $type: "null" } },
        { date: { $exists: false } },
        { date: { $type: "null" } },
        { date: "" },
        { startTime: { $exists: false } },
        { startTime: { $type: "null" } },
        { startTime: "" },
      ],
    } as Filter<AppointmentDocument>),
  ]);

  return {
    duplicateConfirmedAppointments: duplicates.map((row) => ({
      providerId: row._id.providerId ? row._id.providerId.toHexString() : null,
      date: row._id.date ?? null,
      startTime: row._id.startTime ?? null,
      count: row.count,
      appointmentIds: row.appointmentIds.map((id) => id.toHexString()),
    })),
    missingRequiredFields,
  };
}

/**
 * Creates catalog indexes required for uniqueness, ownership lookups and the
 * public discovery filter/sort/pagination paths. Safe to run on every startup.
 */
export async function ensureIndexes(): Promise<void> {
  await departmentsCollection().createIndexes([
    { key: { slug: 1 }, name: "uniq_department_slug", unique: true },
    { key: { nameKey: 1 }, name: "uniq_department_name_key", unique: true },
    { key: { isActive: 1 }, name: "department_is_active" },
  ]);

  await providersCollection().createIndexes([
    { key: { slug: 1 }, name: "uniq_provider_slug", unique: true },
    { key: { ownerId: 1 }, name: "provider_owner", unique: true },
    {
      key: { providerType: 1, verificationStatus: 1, isActive: 1 },
      name: "provider_public_status",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        departmentIds: 1,
      },
      name: "provider_discovery_department",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        location: 1,
      },
      name: "provider_discovery_location",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        consultationFee: 1,
      },
      name: "provider_discovery_fee",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        experienceYears: -1,
      },
      name: "provider_discovery_experience",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        ratingAverage: -1,
        ratingCount: -1,
        experienceYears: -1,
        createdAt: -1,
      },
      name: "provider_discovery_featured",
    },
    {
      key: { providerType: 1, verificationStatus: 1, isActive: 1, createdAt: -1 },
      name: "provider_discovery_newest",
    },
    {
      key: { verificationStatus: 1, updatedAt: -1 },
      name: "provider_admin_queue",
    },
    { key: { clinicId: 1 }, name: "provider_clinic_affiliation" },
  ]);

  await slotsCollection().createIndexes([
    {
      key: { providerId: 1, date: 1, startMinutes: 1 },
      name: "uniq_slot_provider_date_start",
      unique: true,
    },
    {
      key: { providerId: 1, status: 1, startAt: 1 },
      name: "slot_provider_status_time",
    },
    {
      key: { providerId: 1, date: 1, status: 1 },
      name: "slot_provider_date_status",
    },
    { key: { ownerId: 1, startAt: 1 }, name: "slot_owner_time" },
  ]);

  const confirmedIndexAudit = await auditConfirmedAppointmentIndexSafety();
  if (
    confirmedIndexAudit.duplicateConfirmedAppointments.length > 0 ||
    confirmedIndexAudit.missingRequiredFields > 0
  ) {
    throw new Error(
      `Cannot create ${CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME}: found ${confirmedIndexAudit.duplicateConfirmedAppointments.length} duplicate confirmed appointment group(s) and ${confirmedIndexAudit.missingRequiredFields} confirmed appointment(s) missing providerId/date/startTime. Resolve the data manually before starting the server.`,
    );
  }

  await appointmentsCollection().createIndexes([
    { key: { code: 1 }, name: "uniq_appointment_code", unique: true },
    {
      key: { providerId: 1, date: 1, startTime: 1 },
      name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
      unique: true,
      partialFilterExpression: { status: "confirmed" },
    },
    {
      key: { patientId: 1, startAt: -1 },
      name: "appointment_patient_time",
    },
    {
      key: { patientId: 1, createdAt: -1, _id: -1 },
      name: "appointment_patient_created",
    },
    {
      key: { providerId: 1, startAt: 1 },
      name: "appointment_provider_time",
    },
    {
      key: { providerId: 1, status: 1, startAt: 1 },
      name: "appointment_provider_status_time",
    },
    {
      key: { patientId: 1, providerId: 1, startAt: -1 },
      name: "appointment_patient_provider_time",
    },
    { key: { slotId: 1 }, name: "appointment_slot" },
    { key: { status: 1, startAt: 1 }, name: "appointment_status_time" },
    {
      key: { paymentStatus: 1, paymentDeadline: 1 },
      name: "appointment_payment_deadline",
    },
    {
      key: { patientId: 1, paymentDeadline: 1 },
      name: "appointment_patient_payment_deadline",
    },
    { key: { startAt: 1 }, name: "appointment_start_at" },
  ]);

  await transactionsCollection().createIndexes([
    { key: { code: 1 }, name: "uniq_transaction_code", unique: true },
    {
      key: { appointmentId: 1 },
      name: "uniq_active_transaction_appointment",
      unique: true,
      partialFilterExpression: { active: true },
    },
    {
      key: { stripeCheckoutSessionId: 1 },
      name: "uniq_transaction_checkout_session",
      unique: true,
      partialFilterExpression: { stripeCheckoutSessionId: { $type: "string" } },
    },
    {
      key: { stripePaymentIntentId: 1 },
      name: "transaction_payment_intent",
      partialFilterExpression: { stripePaymentIntentId: { $type: "string" } },
    },
    {
      key: { patientId: 1, createdAt: -1 },
      name: "transaction_patient_created",
    },
    {
      key: { appointmentId: 1, createdAt: -1 },
      name: "transaction_appointment_created",
    },
    {
      key: { providerId: 1, createdAt: -1 },
      name: "transaction_provider_created",
    },
    {
      key: { status: 1, createdAt: -1 },
      name: "transaction_status_created",
    },
    { key: { createdAt: -1 }, name: "transaction_created" },
    {
      key: { status: 1, paidAt: 1 },
      name: "transaction_status_paid_at",
    },
    {
      key: { providerId: 1, status: 1, paidAt: 1 },
      name: "transaction_provider_status_paid_at",
    },
  ]);

  await stripeEventsCollection().createIndexes([
    { key: { eventId: 1 }, name: "uniq_stripe_event_id", unique: true },
    { key: { processedAt: -1 }, name: "stripe_event_processed" },
  ]);

  await prescriptionsCollection().createIndexes([
    { key: { appointmentId: 1 }, name: "uniq_prescription_appointment", unique: true },
    {
      key: { patientId: 1, createdAt: -1, _id: -1 },
      name: "prescription_patient_created",
    },
    { key: { doctorId: 1, issuedAt: -1 }, name: "prescription_doctor_issued" },
  ]);

  await reviewsCollection().createIndexes([
    { key: { appointmentId: 1 }, name: "uniq_review_appointment", unique: true },
    {
      key: { doctorId: 1, isVisible: 1, createdAt: -1 },
      name: "review_doctor_visible_created",
    },
    { key: { patientId: 1, createdAt: -1 }, name: "review_patient_created" },
    { key: { isVisible: 1, createdAt: -1 }, name: "review_visibility_created" },
  ]);

  await supportTicketsCollection().createIndexes([
    { key: { code: 1 }, name: "uniq_support_ticket_code", unique: true },
    { key: { createdAt: -1 }, name: "support_ticket_created" },
    { key: { email: 1, createdAt: -1 }, name: "support_ticket_email_created" },
    {
      key: { status: 1, createdAt: -1 },
      name: "support_ticket_status_created",
    },
  ]);
}
