import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { ObjectId, type Collection } from "mongodb";
import {
  startTestEnvironment,
  type TestEnvironment,
} from "../../test/testEnvironment.js";

let env: TestEnvironment;
let apiServer: Server;
let apiBaseUrl: string;

/* eslint-disable @typescript-eslint/no-explicit-any */
let appointmentsCollection: Collection<any>;
let slotsCollection: Collection<any>;
let providersCollection: Collection<any>;
let ensureIndexes: () => Promise<void>;
let auditConfirmedAppointmentIndexSafety: () => Promise<{
  duplicateConfirmedAppointments: Array<{
    providerId: string | null;
    providerIdType: string;
    date: string | null;
    dateType: string;
    startTime: string | null;
    startTimeType: string;
    count: number;
    appointmentIds: string[];
  }>;
  duplicateGroupsTruncated: boolean;
  diagnosticGroups: Array<{
    issue: string;
    count: number;
    appointmentIds: string[];
  }>;
}>;
let bookAppointment: (
  patientId: ObjectId,
  slotId: string,
  symptoms: string,
) => Promise<{ id: string; status: string }>;
let claimSlotAndInsertAppointment: (
  slot: Record<string, unknown>,
  base: Record<string, unknown>,
  patientId: ObjectId,
  now: Date,
) => Promise<{ _id: ObjectId }>;
let updateOperatorAppointmentStatus: (
  ownerId: ObjectId,
  operatorId: ObjectId,
  appointmentId: string,
  input: { status: string; note?: string },
) => Promise<{ id: string; status: string }>;
let buildConfirmedAppointmentConflictFilter: (
  providerId: ObjectId,
  date: string,
  startTime: string,
  excludeAppointmentId?: ObjectId,
) => Record<string, unknown>;
let isConfirmedAppointmentSlotDuplicateKeyError: (error: unknown) => boolean;
let CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE: string;
let CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME: string;
let ApiErrorClass: new (statusCode: number, message: string) => Error & {
  statusCode: number;
};

const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
const futureDateString = futureDate.toISOString().slice(0, 10);
const futureStartAt = new Date(
  Date.UTC(
    futureDate.getUTCFullYear(),
    futureDate.getUTCMonth(),
    futureDate.getUTCDate(),
    10,
    0,
    0,
  ),
);
const futureEndAt = new Date(futureStartAt.getTime() + 30 * 60 * 1000);

async function seedProvider(input: {
  ownerId?: ObjectId;
  name?: string;
  verificationStatus?: "pending" | "approved" | "rejected" | "suspended";
  isActive?: boolean;
} = {}): Promise<{ _id: ObjectId; ownerId: ObjectId }> {
  const _id = new ObjectId();
  const ownerId = input.ownerId ?? new ObjectId();
  const now = new Date();
  await providersCollection.insertOne({
    _id,
    ownerId,
    providerType: "doctor",
    name: input.name ?? "Dr Conflict",
    slug: `dr-conflict-${_id.toHexString().slice(-8)}`,
    image: null,
    bio: "",
    departmentIds: [],
    qualifications: [],
    licenseNumber: "TEST-LICENSE",
    experienceYears: 5,
    consultationFee: 50,
    location: "Test City",
    address: null,
    consultationModes: ["in-person", "online"],
    clinicId: null,
    documentUrls: [],
    verificationStatus: input.verificationStatus ?? "approved",
    rejectionReason: null,
    isActive: input.isActive ?? true,
    verifiedAt: now,
    verifiedBy: null,
    suspendedAt: null,
    statusHistory: [],
    ratingAverage: 0,
    ratingCount: 0,
    ratingRevision: 0,
    ratingUpdatedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  return { _id, ownerId };
}

async function seedSlot(input: {
  providerId: ObjectId;
  ownerId: ObjectId;
  date?: string;
  startTime?: string;
  startMinutes?: number;
  startAt?: Date;
}): Promise<Record<string, unknown> & { _id: ObjectId }> {
  const _id = new ObjectId();
  const date = input.date ?? futureDateString;
  const startTime = input.startTime ?? "10:00";
  const startMinutes = input.startMinutes ?? 600;
  const startAt = input.startAt ?? futureStartAt;
  const now = new Date();
  const slot = {
    _id,
    providerId: input.providerId,
    ownerId: input.ownerId,
    clinicId: null,
    date,
    startTime,
    endTime: "10:30",
    startMinutes,
    endMinutes: startMinutes + 30,
    startAt,
    endAt: new Date(startAt.getTime() + 30 * 60 * 1000),
    consultationFee: 50,
    mode: "in-person",
    status: "available",
    appointmentId: null,
    createdAt: now,
    updatedAt: now,
  };
  await slotsCollection.insertOne(slot);
  return slot;
}

function buildAppointmentDoc(input: {
  providerId: ObjectId;
  ownerId?: ObjectId;
  patientId?: ObjectId;
  slotId?: ObjectId;
  date?: string;
  startTime?: string;
  startAt?: Date;
  status?: string;
  code?: string;
}): Record<string, unknown> {
  const _id = new ObjectId();
  const date = input.date ?? futureDateString;
  const startTime = input.startTime ?? "10:00";
  const startAt = input.startAt ?? futureStartAt;
  return {
    _id,
    code: input.code ?? `CS-TEST-${_id.toHexString().slice(-10).toUpperCase()}`,
    slotId: input.slotId ?? new ObjectId(),
    symptoms: null,
    patientId: input.patientId ?? new ObjectId(),
    providerId: input.providerId,
    providerOwnerId: input.ownerId ?? new ObjectId(),
    providerName: "Dr Conflict",
    providerSlug: "dr-conflict",
    providerType: "doctor",
    providerImage: null,
    departmentId: null,
    departmentName: null,
    clinicId: null,
    clinicName: null,
    date,
    startTime,
    endTime: "10:30",
    startAt,
    endAt: new Date(startAt.getTime() + 30 * 60 * 1000),
    mode: "in-person",
    consultationFee: 50,
    status: input.status ?? "confirmed",
    paymentStatus: "unpaid",
    paymentDeadline: null,
    paidAt: null,
    latestTransactionId: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    statusHistory: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

async function seedAppointment(
  input: Parameters<typeof buildAppointmentDoc>[0],
): Promise<{ _id: ObjectId; doc: Record<string, unknown> }> {
  const doc = buildAppointmentDoc(input);
  await appointmentsCollection.insertOne(doc);
  return { _id: doc._id as ObjectId, doc };
}

function buildBookingBase(
  slot: Record<string, unknown>,
  provider: { _id: ObjectId; ownerId: ObjectId },
  patientId: ObjectId,
): Record<string, unknown> {
  const now = new Date();
  return {
    slotId: slot._id as ObjectId,
    symptoms: null,
    patientId,
    providerId: provider._id,
    providerOwnerId: provider.ownerId,
    providerName: "Dr Conflict",
    providerSlug: "dr-conflict",
    providerType: "doctor",
    providerImage: null,
    departmentId: null,
    departmentName: null,
    clinicId: null,
    clinicName: null,
    date: slot.date as string,
    startTime: slot.startTime as string,
    endTime: slot.endTime as string,
    startAt: slot.startAt as Date,
    endAt: slot.endAt as Date,
    mode: slot.mode as string,
    consultationFee: slot.consultationFee as number,
    createdAt: now,
    updatedAt: now,
  };
}

before(async () => {
  env = await startTestEnvironment();

  const indexesModule = await import("../../config/indexes.js");
  ensureIndexes = indexesModule.ensureIndexes;
  auditConfirmedAppointmentIndexSafety =
    indexesModule.auditConfirmedAppointmentIndexSafety;

  const appointmentModel = await import("./appointment.model.js");
  appointmentsCollection = appointmentModel.appointmentsCollection();
  const slotModel = await import("../slot/slot.model.js");
  slotsCollection = slotModel.slotsCollection();
  const providerModel = await import("../provider/provider.model.js");
  providersCollection = providerModel.providersCollection();

  const conflictModule = await import("./appointment.conflict.js");
  buildConfirmedAppointmentConflictFilter =
    conflictModule.buildConfirmedAppointmentConflictFilter;
  isConfirmedAppointmentSlotDuplicateKeyError =
    conflictModule.isConfirmedAppointmentSlotDuplicateKeyError;
  CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE =
    conflictModule.CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE;
  CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME =
    conflictModule.CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME;

  const serviceModule = await import("./appointment.service.js");
  bookAppointment = serviceModule.bookAppointment as typeof bookAppointment;
  claimSlotAndInsertAppointment =
    serviceModule.claimSlotAndInsertAppointment as unknown as typeof claimSlotAndInsertAppointment;
  updateOperatorAppointmentStatus =
    serviceModule.updateOperatorAppointmentStatus as typeof updateOperatorAppointmentStatus;

  const apiErrorModule = await import("../../utils/ApiError.js");
  ApiErrorClass = apiErrorModule.ApiError as unknown as typeof ApiErrorClass;

  const audit = await auditConfirmedAppointmentIndexSafety();
  assert.equal(audit.duplicateConfirmedAppointments.length, 0);
  assert.equal(audit.diagnosticGroups.length, 0);
  await ensureIndexes();

  const { createApp } = await import("../../app.js");
  const app = createApp({
    handler: async () => new Response("not used"),
  } as never);
  apiServer = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => {
    apiServer.once("listening", () => resolve());
  });
  const address = apiServer.address() as AddressInfo;
  apiBaseUrl = `http://127.0.0.1:${address.port}`;
});

beforeEach(async () => {
  await Promise.all([
    appointmentsCollection.deleteMany({}),
    slotsCollection.deleteMany({}),
    providersCollection.deleteMany({}),
    env.db.collection("transactions").deleteMany({}),
    env.db.collection("reviews").deleteMany({}),
    env.db.collection("user").deleteMany({}),
    env.db.collection("session").deleteMany({}),
  ]);
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    apiServer.close((error) => (error ? reject(error) : resolve()));
  });
  await env.close();
});

test("conflict filter helper targets exact provider, date, time and confirmed status", () => {
  const providerId = new ObjectId();
  const excludeId = new ObjectId();

  assert.deepEqual(
    buildConfirmedAppointmentConflictFilter(providerId, "2026-12-30", "10:00"),
    {
      providerId,
      date: "2026-12-30",
      startTime: "10:00",
      status: "confirmed",
    },
  );
  assert.deepEqual(
    buildConfirmedAppointmentConflictFilter(
      providerId,
      "2026-12-30",
      "10:00",
      excludeId,
    ),
    {
      providerId,
      date: "2026-12-30",
      startTime: "10:00",
      status: "confirmed",
      _id: { $ne: excludeId },
    },
  );
  assert.notDeepEqual(
    buildConfirmedAppointmentConflictFilter(providerId, "2026-12-30", "10:30"),
    buildConfirmedAppointmentConflictFilter(providerId, "2026-12-30", "10:00"),
  );
  assert.notDeepEqual(
    buildConfirmedAppointmentConflictFilter(providerId, "2026-12-31", "10:00"),
    buildConfirmedAppointmentConflictFilter(providerId, "2026-12-30", "10:00"),
  );
});

test("duplicate-key classification only matches the confirmed appointment slot index", () => {
  assert.equal(
    isConfirmedAppointmentSlotDuplicateKeyError({
      code: 11000,
      message:
        "E11000 duplicate key error collection: db.appointments index: uniq_confirmed_appointment_slot dup key: { providerId: ... }",
    }),
    true,
  );
  assert.equal(
    isConfirmedAppointmentSlotDuplicateKeyError({
      code: 11000,
      keyPattern: { providerId: 1, date: 1, startTime: 1 },
    }),
    true,
  );
  assert.equal(
    isConfirmedAppointmentSlotDuplicateKeyError({
      code: 11000,
      message:
        "E11000 duplicate key error collection: db.appointments index: uniq_appointment_code dup key: { code: ... }",
    }),
    false,
  );
  assert.equal(
    isConfirmedAppointmentSlotDuplicateKeyError({
      code: 11001,
      message: "uniq_confirmed_appointment_slot",
    }),
    false,
  );
});

test("index preflight detects duplicates and reports missing fields without repairing records", async () => {
  await appointmentsCollection.dropIndex(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME);
  try {
    const provider = await seedProvider();
    await seedAppointment({
      providerId: provider._id,
      ownerId: provider.ownerId,
      status: "confirmed",
    });
    await seedAppointment({
      providerId: provider._id,
      ownerId: provider.ownerId,
      status: "confirmed",
    });
    const missingFieldsDoc = buildAppointmentDoc({
      providerId: provider._id,
      ownerId: provider.ownerId,
      status: "confirmed",
    });
    delete missingFieldsDoc.date;
    await appointmentsCollection.insertOne(missingFieldsDoc);

    const audit = await auditConfirmedAppointmentIndexSafety();
    assert.equal(audit.duplicateConfirmedAppointments.length, 1);
    assert.equal(audit.duplicateConfirmedAppointments[0]?.count, 2);
    assert.equal(audit.duplicateConfirmedAppointments[0]?.providerId, provider._id.toHexString());
    assert.equal(audit.duplicateConfirmedAppointments[0]?.date, futureDateString);
    assert.equal(audit.duplicateConfirmedAppointments[0]?.startTime, "10:00");
    const missingDateDiagnostic = audit.diagnosticGroups.find(
      (group) => group.issue === "date:missingOrNull",
    );
    assert.equal(missingDateDiagnostic?.count, 1);

    // Preflight is read-only: the conflicting records are still present.
    assert.equal(await appointmentsCollection.countDocuments({}), 3);
  } finally {
    await appointmentsCollection.deleteMany({});
    await ensureIndexes();
  }
});

test("partial unique index is created for confirmed appointments only", async () => {
  const indexes = await appointmentsCollection.indexes();
  const confirmedIndex = indexes.find(
    (index) => index.name === CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
  );
  assert.ok(confirmedIndex);
  assert.deepEqual(confirmedIndex.key, {
    providerId: 1,
    date: 1,
    startTime: 1,
  });
  assert.equal(confirmedIndex.unique, true);
  assert.deepEqual(confirmedIndex.partialFilterExpression, {
    status: "confirmed",
  });

  const provider = await seedProvider();
  await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "confirmed",
  });
  const duplicate = buildAppointmentDoc({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "confirmed",
  });
  await assert.rejects(
    appointmentsCollection.insertOne(duplicate),
    (error) => isConfirmedAppointmentSlotDuplicateKeyError(error),
  );

  // Pending appointments are outside the partial index and remain allowed.
  const pending = buildAppointmentDoc({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "pending",
  });
  await appointmentsCollection.insertOne(pending);
  assert.equal(await appointmentsCollection.countDocuments({}), 2);
});

test("booking rejects when a confirmed appointment already occupies the slot", async () => {
  const provider = await seedProvider();
  const slot = await seedSlot({
    providerId: provider._id,
    ownerId: provider.ownerId,
  });
  await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "confirmed",
  });

  await assert.rejects(
    bookAppointment(
      new ObjectId(),
      slot._id.toHexString(),
      "Fever and headache",
    ),
    (error) =>
      error instanceof ApiErrorClass &&
      error.statusCode === 409 &&
      error.message === CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE,
  );

  const storedSlot = await slotsCollection.findOne({ _id: slot._id });
  assert.equal(storedSlot?.status, "available");
  assert.equal(storedSlot?.appointmentId, null);
  assert.equal(await appointmentsCollection.countDocuments({}), 1);
});

test("authoritative post-claim conflict check rolls the claimed slot back", async () => {
  const provider = await seedProvider();
  const slot = await seedSlot({
    providerId: provider._id,
    ownerId: provider.ownerId,
  });
  await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "confirmed",
  });

  await assert.rejects(
    claimSlotAndInsertAppointment(
      slot,
      buildBookingBase(slot, provider, new ObjectId()),
      new ObjectId(),
      new Date(),
    ),
    (error) =>
      error instanceof ApiErrorClass &&
      error.statusCode === 409 &&
      error.message === CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE,
  );

  const storedSlot = await slotsCollection.findOne({ _id: slot._id });
  assert.equal(storedSlot?.status, "available");
  assert.equal(storedSlot?.appointmentId, null);
  assert.equal(await appointmentsCollection.countDocuments({}), 1);
});

test("operator confirmation rejects when another confirmed appointment occupies the slot", async () => {
  const operator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const provider = await seedProvider({ ownerId: operator.userId });
  await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "confirmed",
  });
  const pending = await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "pending",
  });

  await assert.rejects(
    updateOperatorAppointmentStatus(
      operator.userId,
      operator.userId,
      pending._id.toHexString(),
      { status: "confirmed" },
    ),
    (error) =>
      error instanceof ApiErrorClass &&
      error.statusCode === 409 &&
      error.message === CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE,
  );

  const stored = await appointmentsCollection.findOne({ _id: pending._id });
  assert.equal(stored?.status, "pending");
  assert.equal(
    await appointmentsCollection.countDocuments({ status: "confirmed" }),
    1,
  );

  // Confirming an appointment with no competing confirmed record succeeds.
  const soloOperator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const soloProviderOwned = await seedProvider({
    ownerId: soloOperator.userId,
  });
  const soloPending = await seedAppointment({
    providerId: soloProviderOwned._id,
    ownerId: soloProviderOwned.ownerId,
    status: "pending",
  });
  const confirmed = await updateOperatorAppointmentStatus(
    soloOperator.userId,
    soloOperator.userId,
    soloPending._id.toHexString(),
    { status: "confirmed" },
  );
  assert.equal(confirmed.status, "confirmed");
});

test("concurrent confirmations allow only one confirmed appointment and reject the other with 409", async () => {
  const operator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const provider = await seedProvider({ ownerId: operator.userId });
  const first = await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "pending",
  });
  const second = await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "pending",
  });

  const results = await Promise.allSettled([
    updateOperatorAppointmentStatus(
      operator.userId,
      operator.userId,
      first._id.toHexString(),
      { status: "confirmed" },
    ),
    updateOperatorAppointmentStatus(
      operator.userId,
      operator.userId,
      second._id.toHexString(),
      { status: "confirmed" },
    ),
  ]);

  const fulfilled = results.filter((result) => result.status === "fulfilled");
  const rejected = results.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  const reason = rejected[0]?.reason;
  assert.ok(reason instanceof ApiErrorClass);
  assert.equal(reason.statusCode, 409);
  assert.equal(reason.message, CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE);

  assert.equal(
    await appointmentsCollection.countDocuments({
      providerId: provider._id,
      date: futureDateString,
      startTime: "10:00",
      status: "confirmed",
    }),
    1,
  );
});

test("existing slot concurrency still allows only one booking", async () => {
  const provider = await seedProvider();
  const slot = await seedSlot({
    providerId: provider._id,
    ownerId: provider.ownerId,
  });

  const results = await Promise.allSettled([
    bookAppointment(
      new ObjectId(),
      slot._id.toHexString(),
      "Fever and headache",
    ),
    bookAppointment(
      new ObjectId(),
      slot._id.toHexString(),
      "Fever and headache",
    ),
  ]);

  const fulfilled = results.filter(
    (result): result is PromiseFulfilledResult<{ id: string; status: string }> =>
      result.status === "fulfilled",
  );
  const rejected = results.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  const reason = rejected[0]?.reason;
  assert.ok(reason instanceof ApiErrorClass);
  assert.equal(reason.statusCode, 409);
  assert.equal(reason.message, "This slot is no longer available.");

  assert.equal(
    await appointmentsCollection.countDocuments({ slotId: slot._id }),
    1,
  );
  const storedSlot = await slotsCollection.findOne({ _id: slot._id });
  assert.equal(storedSlot?.status, "booked");
  assert.equal(
    storedSlot?.appointmentId?.toHexString(),
    fulfilled[0]?.value.id,
  );
});

test("cancelling a confirmed appointment releases the slot for legitimate rebooking", async () => {
  const operator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const provider = await seedProvider({ ownerId: operator.userId });
  const slot = await seedSlot({
    providerId: provider._id,
    ownerId: provider.ownerId,
  });

  const booked = await bookAppointment(
    new ObjectId(),
    slot._id.toHexString(),
    "Fever and headache",
  );
  const confirmed = await updateOperatorAppointmentStatus(
    operator.userId,
    operator.userId,
    booked.id,
    { status: "confirmed" },
  );
  assert.equal(confirmed.status, "confirmed");
  assert.equal(
    await appointmentsCollection.countDocuments({ status: "confirmed" }),
    1,
  );

  const cancelled = await updateOperatorAppointmentStatus(
    operator.userId,
    operator.userId,
    booked.id,
    { status: "cancelled" },
  );
  assert.equal(cancelled.status, "cancelled");
  const releasedSlot = await slotsCollection.findOne({ _id: slot._id });
  assert.equal(releasedSlot?.status, "available");
  assert.equal(releasedSlot?.appointmentId, null);

  const rebooked = await bookAppointment(
    new ObjectId(),
    slot._id.toHexString(),
    "Fever and headache",
  );
  assert.notEqual(rebooked.id, booked.id);
  assert.equal(rebooked.status, "pending");
  const rebookedSlot = await slotsCollection.findOne({ _id: slot._id });
  assert.equal(rebookedSlot?.status, "booked");
  assert.equal(rebookedSlot?.appointmentId?.toHexString(), rebooked.id);
});

test("appointment-code duplicate-key retry behavior remains intact for non-conflict indexes", async () => {
  await appointmentsCollection.createIndex(
    { patientId: 1 },
    { name: "test_unique_patient_id", unique: true },
  );
  try {
    const provider = await seedProvider();
    const slot = await seedSlot({
      providerId: provider._id,
      ownerId: provider.ownerId,
    });
    const patientId = new ObjectId();
    await seedAppointment({
      providerId: provider._id,
      ownerId: provider.ownerId,
      patientId,
      status: "pending",
    });

    await assert.rejects(
      bookAppointment(
        patientId,
        slot._id.toHexString(),
        "Fever and headache",
      ),
      (error) =>
        error instanceof ApiErrorClass &&
        error.statusCode === 500 &&
        error.message ===
          "Unable to generate a unique appointment code. Please try again.",
    );

    const storedSlot = await slotsCollection.findOne({ _id: slot._id });
    assert.equal(storedSlot?.status, "available");
    assert.equal(storedSlot?.appointmentId, null);
    assert.equal(await appointmentsCollection.countDocuments({}), 1);
  } finally {
    await appointmentsCollection.dropIndex("test_unique_patient_id");
  }
});

test("booking conflict returns a clean HTTP 409 response", async () => {
  const patient = await env.createAuthUser({
    role: "user",
    approvalStatus: "approved",
  });
  const provider = await seedProvider();
  const slot = await seedSlot({
    providerId: provider._id,
    ownerId: provider.ownerId,
  });
  await seedAppointment({
    providerId: provider._id,
    ownerId: provider.ownerId,
    status: "confirmed",
  });

  const response = await fetch(`${apiBaseUrl}/api/v1/appointments`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${patient.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      slotId: slot._id.toHexString(),
      symptoms: "Fever and headache",
    }),
  });
  const body = (await response.json()) as {
    success: boolean;
    message: string;
  };
  assert.equal(response.status, 409);
  assert.equal(body.success, false);
  assert.equal(body.message, CONFIRMED_APPOINTMENT_CONFLICT_MESSAGE);

  const storedSlot = await slotsCollection.findOne({ _id: slot._id });
  assert.equal(storedSlot?.status, "available");
  assert.equal(storedSlot?.appointmentId, null);
});

test("booking rejects missing, empty and whitespace-only symptoms with a clear validation error", async () => {
  const patient = await env.createAuthUser({
    role: "user",
    approvalStatus: "approved",
  });
  const provider = await seedProvider();
  const slot = await seedSlot({
    providerId: provider._id,
    ownerId: provider.ownerId,
  });

  const invalidPayloads = [
    { slotId: slot._id.toHexString() },
    { slotId: slot._id.toHexString(), symptoms: "" },
    { slotId: slot._id.toHexString(), symptoms: "   \t\n  " },
  ];

  for (const payload of invalidPayloads) {
    const response = await fetch(`${apiBaseUrl}/api/v1/appointments`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${patient.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const body = (await response.json()) as {
      success: boolean;
      message: string;
      details?: Array<{ path?: unknown[]; message?: string }>;
    };
    assert.equal(response.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.message, "Invalid booking request.");
    assert.ok(
      body.details?.some(
        (issue) =>
          issue.path?.[0] === "symptoms" &&
          issue.message === "Symptoms or reason for visit is required.",
      ),
    );
  }

  assert.equal(await appointmentsCollection.countDocuments({}), 0);
  const storedSlot = await slotsCollection.findOne({ _id: slot._id });
  assert.equal(storedSlot?.status, "available");
  assert.equal(storedSlot?.appointmentId, null);
});
