import {
  BSON,
  ObjectId,
  type Document,
  type IndexDescriptionInfo,
} from "mongodb";
import { appointmentsCollection } from "../modules/appointment/appointment.model.js";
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

const MAX_REPORTED_DUPLICATE_GROUPS = 20;
const MAX_REPORTED_APPOINTMENT_IDS = 5;

const CONFIRMED_APPOINTMENT_SLOT_INDEX_KEY = {
  providerId: 1,
  date: 1,
  startTime: 1,
} as const;

const CONFIRMED_APPOINTMENT_SLOT_INDEX_PARTIAL_FILTER = {
  status: "confirmed",
} as const;

export interface DuplicateConfirmedAppointmentGroup {
  providerId: string | null;
  providerIdType: string;
  date: string | null;
  dateType: string;
  startTime: string | null;
  startTimeType: string;
  count: number;
  appointmentIds: string[];
}

export interface ConfirmedAppointmentDiagnosticGroup {
  issue: string;
  count: number;
  appointmentIds: string[];
}

export interface ConfirmedAppointmentIndexAudit {
  duplicateConfirmedAppointments: DuplicateConfirmedAppointmentGroup[];
  duplicateGroupsTruncated: boolean;
  diagnosticGroups: ConfirmedAppointmentDiagnosticGroup[];
}

export type ConfirmedAppointmentIndexSafetyReason =
  | "existing-index-mismatch"
  | "conflicting-index"
  | "duplicate-confirmed-appointments"
  | "unsafe-multikey-values"
  | "index-creation-duplicate-key"
  | "index-creation-definition-conflict";

export class ConfirmedAppointmentIndexSafetyError extends Error {
  readonly reason: ConfirmedAppointmentIndexSafetyReason;

  constructor(
    reason: ConfirmedAppointmentIndexSafetyReason,
    message: string,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "ConfirmedAppointmentIndexSafetyError";
    this.reason = reason;
  }
}

export type ConfirmedAppointmentSlotIndexInspection =
  | { status: "missing" }
  | { status: "valid"; index: IndexDescriptionInfo }
  | { status: "invalid"; reason: string; index: IndexDescriptionInfo }
  | { status: "conflicting"; reason: string; index: IndexDescriptionInfo };

interface DuplicateAggregationRow {
  _id: {
    providerId?: unknown;
    date?: unknown;
    startTime?: unknown;
  };
  count: number;
  appointmentIds?: unknown[];
}

interface DiagnosticAggregationRow {
  _id: string;
  count: number;
  appointmentIds?: unknown[];
}

function getMongoErrorCode(error: unknown): number | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "number"
  ) {
    return (error as { code: number }).code;
  }
  return undefined;
}

function serializeBsonValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof ObjectId) return value.toHexString();
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") {
    return String(value);
  }
  if (typeof value === "boolean") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return `[${value
      .map((item) => serializeBsonValue(item) ?? "null")
      .join(", ")}]`;
  }
  try {
    return BSON.EJSON.stringify(value);
  } catch {
    try {
      return String(value);
    } catch {
      return "[unserializable]";
    }
  }
}

function safeStringify(value: unknown): string {
  if (value === undefined) return "undefined";
  try {
    return BSON.EJSON.stringify(value);
  } catch {
    return serializeBsonValue(value) ?? "null";
  }
}

function bsonValueTypeName(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (value instanceof ObjectId) return "objectId";
  if (value instanceof Date) return "date";
  if (Array.isArray(value)) return "array";
  if (typeof value === "string") return "string";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "bool";
  if (typeof value === "bigint") return "long";
  if (value instanceof RegExp) return "regex";
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return "binData";
  if (typeof value === "object") {
    const constructorName = (value as { constructor?: { name?: unknown } })
      .constructor?.name;
    if (constructorName === "Decimal128") return "decimal";
    if (constructorName === "Long") return "long";
    if (constructorName === "Double") return "double";
    if (constructorName === "Binary" || constructorName === "UUID") {
      return "binData";
    }
    return "object";
  }
  return typeof value;
}

function isExactIndexKey(key: unknown): boolean {
  if (!key || typeof key !== "object" || Array.isArray(key)) return false;
  const record = key as Record<string, unknown>;
  const keys = Object.keys(record);
  return (
    keys.length === 3 &&
    keys[0] === "providerId" &&
    record.providerId === 1 &&
    keys[1] === "date" &&
    record.date === 1 &&
    keys[2] === "startTime" &&
    record.startTime === 1
  );
}

function isExactPartialFilterExpression(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  return (
    keys.length === 1 &&
    keys[0] === "status" &&
    record.status === CONFIRMED_APPOINTMENT_SLOT_INDEX_PARTIAL_FILTER.status
  );
}

function findIncompatibleIndexOptions(
  index: IndexDescriptionInfo,
): string | null {
  const record = index as Record<string, unknown>;
  if (record.sparse === true) return "sparse: true";
  if (record.hidden === true) return "hidden: true";
  if (record.expireAfterSeconds !== undefined) return "expireAfterSeconds";
  if (record.wildcardProjection !== undefined) return "wildcardProjection";
  if (
    record.weights !== undefined ||
    record.default_language !== undefined ||
    record.language_override !== undefined
  ) {
    return "text index options";
  }
  if (record.storageEngine !== undefined) return "storageEngine";
  if (record.collation !== undefined) {
    const collation = record.collation;
    const locale =
      collation && typeof collation === "object" && !Array.isArray(collation)
        ? (collation as Record<string, unknown>).locale
        : undefined;
    if (locale !== "simple") {
      return `collation ${safeStringify(collation)}`;
    }
  }
  return null;
}

function getConfirmedSlotIndexDefinitionIssue(
  index: IndexDescriptionInfo,
): string | null {
  if (!isExactIndexKey(index.key)) {
    return `expected key { providerId: 1, date: 1, startTime: 1 }, found ${safeStringify(index.key)}`;
  }
  if (index.unique !== true) {
    return `expected unique: true, found ${safeStringify(index.unique)}`;
  }
  if (!isExactPartialFilterExpression(index.partialFilterExpression)) {
    return `expected partialFilterExpression { status: "confirmed" }, found ${safeStringify(index.partialFilterExpression)}`;
  }
  const incompatibleOption = findIncompatibleIndexOptions(index);
  if (incompatibleOption) {
    return `found incompatible option ${incompatibleOption}`;
  }
  return null;
}

/**
 * Inspects the appointments collection indexes without modifying anything.
 * A missing collection is reported as a missing index rather than an error.
 */
export async function inspectConfirmedAppointmentSlotIndex(): Promise<ConfirmedAppointmentSlotIndexInspection> {
  let indexes: IndexDescriptionInfo[];
  try {
    indexes = await appointmentsCollection().listIndexes().toArray();
  } catch (error) {
    if (getMongoErrorCode(error) === 26) {
      return { status: "missing" };
    }
    throw error;
  }

  const indexByName = indexes.find(
    (index) => index.name === CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
  );
  if (indexByName) {
    const reason = getConfirmedSlotIndexDefinitionIssue(indexByName);
    if (!reason) {
      return { status: "valid", index: indexByName };
    }
    return { status: "invalid", reason, index: indexByName };
  }

  const conflictingIndex = indexes.find((index) =>
    isExactIndexKey(index.key),
  );
  if (conflictingIndex) {
    return {
      status: "conflicting",
      reason: `found index "${String(conflictingIndex.name)}" with the same key pattern but a different name`,
      index: conflictingIndex,
    };
  }

  return { status: "missing" };
}

/**
 * Read-only preflight for the confirmed-appointment partial unique index.
 * It reports conflicts and malformed values without deleting, modifying or
 * repairing any records. Missing/null key components are normalized to match
 * MongoDB partial unique index semantics. Array/multikey values are reported
 * as unsafe diagnostics because their uniqueness cannot be reliably audited
 * with a plain grouped-key check.
 */
export async function auditConfirmedAppointmentIndexSafety(): Promise<ConfirmedAppointmentIndexAudit> {
  const appointments = appointmentsCollection();

  const duplicatePipeline: Document[] = [
    { $match: { status: "confirmed" } },
    {
      $group: {
        _id: {
          providerId: { $ifNull: ["$providerId", null] },
          date: { $ifNull: ["$date", null] },
          startTime: { $ifNull: ["$startTime", null] },
        },
        count: { $sum: 1 },
        appointmentIds: {
          $firstN: { input: "$_id", n: MAX_REPORTED_APPOINTMENT_IDS },
        },
      },
    },
    { $match: { count: { $gt: 1 } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: MAX_REPORTED_DUPLICATE_GROUPS + 1 },
  ];

  const diagnosticPipeline: Document[] = [
    { $match: { status: "confirmed" } },
    {
      $project: {
        providerIdType: { $type: "$providerId" },
        dateType: { $type: "$date" },
        startTimeType: { $type: "$startTime" },
        date: 1,
        startTime: 1,
      },
    },
    {
      $project: {
        issues: {
          $concatArrays: [
            {
              $cond: [
                { $eq: ["$providerIdType", "array"] },
                ["providerId:array"],
                [],
              ],
            },
            {
              $cond: [
                { $eq: ["$dateType", "array"] },
                ["date:array"],
                [],
              ],
            },
            {
              $cond: [
                { $eq: ["$startTimeType", "array"] },
                ["startTime:array"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $and: [
                    { $ne: ["$providerIdType", "objectId"] },
                    { $ne: ["$providerIdType", "missing"] },
                    { $ne: ["$providerIdType", "null"] },
                    { $ne: ["$providerIdType", "array"] },
                  ],
                },
                ["providerId:unexpectedType"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $and: [
                    { $ne: ["$dateType", "string"] },
                    { $ne: ["$dateType", "missing"] },
                    { $ne: ["$dateType", "null"] },
                    { $ne: ["$dateType", "array"] },
                  ],
                },
                ["date:unexpectedType"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $and: [
                    { $ne: ["$startTimeType", "string"] },
                    { $ne: ["$startTimeType", "missing"] },
                    { $ne: ["$startTimeType", "null"] },
                    { $ne: ["$startTimeType", "array"] },
                  ],
                },
                ["startTime:unexpectedType"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $in: ["$providerIdType", ["missing", "null"]],
                },
                ["providerId:missingOrNull"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $in: ["$dateType", ["missing", "null"]],
                },
                ["date:missingOrNull"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $in: ["$startTimeType", ["missing", "null"]],
                },
                ["startTime:missingOrNull"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $and: [
                    { $eq: ["$dateType", "string"] },
                    { $eq: ["$date", ""] },
                  ],
                },
                ["date:empty"],
                [],
              ],
            },
            {
              $cond: [
                {
                  $and: [
                    { $eq: ["$startTimeType", "string"] },
                    { $eq: ["$startTime", ""] },
                  ],
                },
                ["startTime:empty"],
                [],
              ],
            },
          ],
        },
      },
    },
    { $unwind: "$issues" },
    {
      $group: {
        _id: "$issues",
        count: { $sum: 1 },
        appointmentIds: {
          $firstN: { input: "$_id", n: MAX_REPORTED_APPOINTMENT_IDS },
        },
      },
    },
    { $sort: { _id: 1 } },
  ];

  const [duplicateRows, diagnosticRows] = await Promise.all([
    appointments
      .aggregate<DuplicateAggregationRow>(duplicatePipeline, {
        allowDiskUse: true,
      })
      .toArray(),
    appointments
      .aggregate<DiagnosticAggregationRow>(diagnosticPipeline, {
        allowDiskUse: true,
      })
      .toArray(),
  ]);

  const duplicateGroupsTruncated =
    duplicateRows.length > MAX_REPORTED_DUPLICATE_GROUPS;
  const boundedDuplicateRows = duplicateGroupsTruncated
    ? duplicateRows.slice(0, MAX_REPORTED_DUPLICATE_GROUPS)
    : duplicateRows;

  return {
    duplicateConfirmedAppointments: boundedDuplicateRows.map((row) => {
      const providerId = row._id.providerId ?? null;
      const date = row._id.date ?? null;
      const startTime = row._id.startTime ?? null;
      return {
        providerId: serializeBsonValue(providerId),
        providerIdType: bsonValueTypeName(providerId),
        date: serializeBsonValue(date),
        dateType: bsonValueTypeName(date),
        startTime: serializeBsonValue(startTime),
        startTimeType: bsonValueTypeName(startTime),
        count: row.count,
        appointmentIds: (row.appointmentIds ?? []).map(
          (id) => serializeBsonValue(id) ?? "null",
        ),
      };
    }),
    duplicateGroupsTruncated,
    diagnosticGroups: diagnosticRows.map((row) => ({
      issue: String(row._id),
      count: row.count,
      appointmentIds: (row.appointmentIds ?? []).map(
        (id) => serializeBsonValue(id) ?? "null",
      ),
    })),
  };
}

async function ensureConfirmedAppointmentSlotIndex(
  audit: typeof auditConfirmedAppointmentIndexSafety,
): Promise<void> {
  const inspection = await inspectConfirmedAppointmentSlotIndex();

  if (inspection.status === "valid") {
    // The exact index already exists; skip the expensive preflight audit.
    return;
  }

  if (inspection.status === "invalid") {
    throw new ConfirmedAppointmentIndexSafetyError(
      "existing-index-mismatch",
      `Existing index "${CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME}" has an incorrect definition: ${inspection.reason}. Expected key { providerId: 1, date: 1, startTime: 1 }, unique: true, partialFilterExpression: { status: "confirmed" }, without incompatible options. Found: ${safeStringify(inspection.index)}. Refusing to modify or replace the index automatically; resolve this manually before starting the server.`,
    );
  }

  if (inspection.status === "conflicting") {
    throw new ConfirmedAppointmentIndexSafetyError(
      "conflicting-index",
      `Cannot create index "${CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME}": ${inspection.reason}. Found: ${safeStringify(inspection.index)}. Refusing to modify or replace indexes automatically; resolve this manually before starting the server.`,
    );
  }

  const auditResult = await audit();
  const duplicateGroups = auditResult.duplicateConfirmedAppointments;
  const arrayGroups = auditResult.diagnosticGroups.filter((group) =>
    group.issue.endsWith(":array"),
  );

  if (duplicateGroups.length > 0) {
    const sampleSummary = duplicateGroups
      .map(
        (group) =>
          `${group.providerIdType}(${group.providerId ?? "null"})/${group.dateType}(${group.date ?? "null"})/${group.startTimeType}(${group.startTime ?? "null"}) x${group.count} [ids: ${group.appointmentIds.join(", ")}]`,
      )
      .join("; ");
    throw new ConfirmedAppointmentIndexSafetyError(
      "duplicate-confirmed-appointments",
      `Cannot create index "${CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME}": found ${duplicateGroups.length}${auditResult.duplicateGroupsTruncated ? "+" : ""} duplicate confirmed appointment key group(s) under partial unique index semantics. Samples: ${sampleSummary}. Resolve the data manually before starting the server; no appointment records were modified.`,
    );
  }

  if (arrayGroups.length > 0) {
    const arraySummary = arrayGroups
      .map(
        (group) =>
          `${group.issue} x${group.count} [ids: ${group.appointmentIds.join(", ")}]`,
      )
      .join("; ");
    throw new ConfirmedAppointmentIndexSafetyError(
      "unsafe-multikey-values",
      `Cannot safely create index "${CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME}": confirmed appointments contain array/multikey values that cannot be reliably audited for uniqueness conflicts. ${arraySummary}. Resolve the data manually before starting the server; no appointment records were modified.`,
    );
  }

  try {
    await appointmentsCollection().createIndex(
      CONFIRMED_APPOINTMENT_SLOT_INDEX_KEY,
      {
        name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
        unique: true,
        partialFilterExpression:
          CONFIRMED_APPOINTMENT_SLOT_INDEX_PARTIAL_FILTER,
      },
    );
  } catch (error) {
    const errorCode = getMongoErrorCode(error);
    if (errorCode === 11000) {
      throw new ConfirmedAppointmentIndexSafetyError(
        "index-creation-duplicate-key",
        `Failed to create index "${CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME}" because duplicate confirmed appointments appeared or were missed during preflight (duplicate key error 11000). Re-run the preflight and resolve the conflicting appointment records manually; no appointment records were modified.`,
        error,
      );
    }
    if (errorCode === 85 || errorCode === 86) {
      throw new ConfirmedAppointmentIndexSafetyError(
        "index-creation-definition-conflict",
        `Failed to create index "${CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME}" because an existing index conflicts with the required definition (MongoDB error ${errorCode}). Refusing to modify or replace indexes automatically; resolve this manually before starting the server.`,
        error,
      );
    }
    throw error;
  }
}

export interface EnsureIndexesOptions {
  auditConfirmedAppointmentIndexSafety?: typeof auditConfirmedAppointmentIndexSafety;
}

/**
 * Creates catalog indexes required for uniqueness, ownership lookups and the
 * public discovery filter/sort/pagination paths. Safe to run on every startup.
 * Unrelated indexes are initialized before the confirmed-appointment slot
 * unique index is inspected or created.
 */
export async function ensureIndexes(
  options: EnsureIndexesOptions = {},
): Promise<void> {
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

  // Unrelated appointment indexes are created separately from the target
  // confirmed-slot unique index so they are still initialized if the target
  // index cannot safely be created.
  await appointmentsCollection().createIndexes([
    { key: { code: 1 }, name: "uniq_appointment_code", unique: true },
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

  await ensureConfirmedAppointmentSlotIndex(
    options.auditConfirmedAppointmentIndexSafety ??
      auditConfirmedAppointmentIndexSafety,
  );
}
