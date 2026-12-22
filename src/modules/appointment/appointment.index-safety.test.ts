import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { ObjectId, type Collection, type IndexDescriptionInfo } from "mongodb";
import {
  startTestEnvironment,
  type TestEnvironment,
} from "../../test/testEnvironment.js";

let env: TestEnvironment;

/* eslint-disable @typescript-eslint/no-explicit-any */
let appointmentsCollection: Collection<any>;
let slotsCollection: Collection<any>;
let departmentsCollection: Collection<any>;

let ensureIndexes: (options?: {
  auditConfirmedAppointmentIndexSafety?: () => Promise<ConfirmedAppointmentIndexAudit>;
}) => Promise<void>;
let auditConfirmedAppointmentIndexSafety: () => Promise<ConfirmedAppointmentIndexAudit>;
let inspectConfirmedAppointmentSlotIndex: () => Promise<{
  status: "missing" | "valid" | "invalid" | "conflicting";
  reason?: string;
  index?: IndexDescriptionInfo;
}>;
let ConfirmedAppointmentIndexSafetyErrorClass: new (
  ...args: any[]
) => Error & { reason: string };
let rollbackClaimedSlot: (
  slotId: ObjectId,
  appointmentId: ObjectId,
) => Promise<void>;
let CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME: string;

interface ConfirmedAppointmentIndexAudit {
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
}

let codeCounter = 0;

function buildAppointmentDoc(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  codeCounter += 1;
  const doc: Record<string, unknown> = {
    _id: new ObjectId(),
    code: `CS-IDX-${Date.now()}-${codeCounter}`,
    status: "confirmed",
    providerId: new ObjectId(),
    date: "2026-12-30",
    startTime: "10:00",
    patientId: new ObjectId(),
    startAt: new Date(),
    createdAt: new Date(),
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete doc[key];
    } else {
      doc[key] = value;
    }
  }
  return doc;
}

async function createExactTargetIndex(): Promise<void> {
  await appointmentsCollection.createIndex(
    { providerId: 1, date: 1, startTime: 1 },
    {
      name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
      unique: true,
      partialFilterExpression: { status: "confirmed" },
    },
  );
}

async function getIndexByName(
  name: string,
): Promise<IndexDescriptionInfo | undefined> {
  const indexes = await appointmentsCollection.indexes();
  return indexes.find((index) => index.name === name);
}

async function dropAppointmentIndexesIfPresent(): Promise<void> {
  try {
    await appointmentsCollection.dropIndexes();
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (code !== 26) throw error;
  }
}

before(async () => {
  env = await startTestEnvironment();

  const indexesModule = await import("../../config/indexes.js");
  ensureIndexes = indexesModule.ensureIndexes as typeof ensureIndexes;
  auditConfirmedAppointmentIndexSafety =
    indexesModule.auditConfirmedAppointmentIndexSafety;
  inspectConfirmedAppointmentSlotIndex =
    indexesModule.inspectConfirmedAppointmentSlotIndex;
  ConfirmedAppointmentIndexSafetyErrorClass =
    indexesModule.ConfirmedAppointmentIndexSafetyError as unknown as typeof ConfirmedAppointmentIndexSafetyErrorClass;

  const appointmentModel = await import("./appointment.model.js");
  appointmentsCollection = appointmentModel.appointmentsCollection();
  const slotModel = await import("../slot/slot.model.js");
  slotsCollection = slotModel.slotsCollection();
  const departmentModel = await import("../department/department.model.js");
  departmentsCollection = departmentModel.departmentsCollection();

  const conflictModule = await import("./appointment.conflict.js");
  CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME =
    conflictModule.CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME;

  const serviceModule = await import("./appointment.service.js");
  rollbackClaimedSlot = serviceModule.rollbackClaimedSlot;
});

beforeEach(async () => {
  await Promise.all([
    appointmentsCollection.deleteMany({}),
    slotsCollection.deleteMany({}),
  ]);
  await dropAppointmentIndexesIfPresent();
});

after(async () => {
  await env.close();
});

test("existing correct confirmed-slot index skips the preflight audit", async () => {
  await createExactTargetIndex();
  let auditCalled = false;

  await ensureIndexes({
    auditConfirmedAppointmentIndexSafety: async () => {
      auditCalled = true;
      throw new Error(
        "preflight audit should not run when the exact index already exists",
      );
    },
  });

  assert.equal(auditCalled, false);
  const targetIndex = await getIndexByName(
    CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
  );
  assert.ok(targetIndex);
  assert.deepEqual(targetIndex.key, {
    providerId: 1,
    date: 1,
    startTime: 1,
  });
  assert.equal(targetIndex.unique, true);
  assert.deepEqual(targetIndex.partialFilterExpression, {
    status: "confirmed",
  });
  assert.ok(await getIndexByName("uniq_appointment_code"));
  assert.ok(await getIndexByName("appointment_patient_time"));
});

test("missing confirmed-slot index with clean data is created", async () => {
  const doc = buildAppointmentDoc();
  await appointmentsCollection.insertOne(doc);

  let auditCalls = 0;
  const realAudit = auditConfirmedAppointmentIndexSafety;
  await ensureIndexes({
    auditConfirmedAppointmentIndexSafety: async () => {
      auditCalls += 1;
      return realAudit();
    },
  });

  assert.equal(auditCalls, 1);
  const targetIndex = await getIndexByName(
    CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
  );
  assert.ok(targetIndex);
  assert.deepEqual(targetIndex.key, {
    providerId: 1,
    date: 1,
    startTime: 1,
  });
  assert.equal(targetIndex.unique, true);
  assert.deepEqual(targetIndex.partialFilterExpression, {
    status: "confirmed",
  });
  assert.equal(
    await appointmentsCollection.countDocuments({ _id: doc._id }),
    1,
  );
  assert.ok(await getIndexByName("uniq_appointment_code"));
  assert.ok(await getIndexByName("appointment_patient_time"));
});

test("missing confirmed-slot index with duplicate confirmed appointments is not created and unrelated indexes still initialize", async () => {
  const providerId = new ObjectId();
  const date = "2026-12-30";
  const startTime = "10:00";
  await appointmentsCollection.insertMany([
    buildAppointmentDoc({ providerId, date, startTime }),
    buildAppointmentDoc({ providerId, date, startTime }),
  ]);

  await assert.rejects(
    ensureIndexes(),
    (error: unknown) =>
      error instanceof ConfirmedAppointmentIndexSafetyErrorClass &&
      (error as Error & { reason: string }).reason ===
        "duplicate-confirmed-appointments" &&
      /duplicate confirmed appointment/i.test(error.message),
  );

  assert.equal(
    await getIndexByName(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME),
    undefined,
  );
  assert.ok(await getIndexByName("uniq_appointment_code"));
  assert.ok(await getIndexByName("appointment_patient_time"));
  const departmentIndexes = await departmentsCollection.indexes();
  assert.ok(
    departmentIndexes.some((index) => index.name === "uniq_department_slug"),
  );
  assert.equal(await appointmentsCollection.countDocuments({}), 2);
});

test("incorrect existing index definitions fail safely without automatic repair", async () => {
  const scenarios: Array<{
    label: string;
    reason: "existing-index-mismatch" | "conflicting-index";
    indexName: string;
    create: () => Promise<string>;
    verifyUnchanged: () => Promise<void>;
  }> = [
    {
      label: "wrong key definition",
      reason: "existing-index-mismatch",
      indexName: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
      create: () =>
        appointmentsCollection.createIndex(
          { providerId: 1, date: 1 },
          {
            name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
            unique: true,
            partialFilterExpression: { status: "confirmed" },
          },
        ),
      verifyUnchanged: async () => {
        const index = await getIndexByName(
          CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
        );
        assert.ok(index);
        assert.deepEqual(index.key, { providerId: 1, date: 1 });
      },
    },
    {
      label: "missing unique option",
      reason: "existing-index-mismatch",
      indexName: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
      create: () =>
        appointmentsCollection.createIndex(
          { providerId: 1, date: 1, startTime: 1 },
          {
            name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
            partialFilterExpression: { status: "confirmed" },
          },
        ),
      verifyUnchanged: async () => {
        const index = await getIndexByName(
          CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
        );
        assert.ok(index);
        assert.notEqual(index.unique, true);
      },
    },
    {
      label: "wrong partial filter expression",
      reason: "existing-index-mismatch",
      indexName: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
      create: () =>
        appointmentsCollection.createIndex(
          { providerId: 1, date: 1, startTime: 1 },
          {
            name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
            unique: true,
            partialFilterExpression: { status: "pending" },
          },
        ),
      verifyUnchanged: async () => {
        const index = await getIndexByName(
          CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
        );
        assert.ok(index);
        assert.deepEqual(index.partialFilterExpression, {
          status: "pending",
        });
      },
    },
    {
      label: "incompatible hidden option",
      reason: "existing-index-mismatch",
      indexName: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
      create: () =>
        appointmentsCollection.createIndex(
          { providerId: 1, date: 1, startTime: 1 },
          {
            name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
            unique: true,
            partialFilterExpression: { status: "confirmed" },
            hidden: true,
          },
        ),
      verifyUnchanged: async () => {
        const index = await getIndexByName(
          CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
        );
        assert.ok(index);
        assert.equal((index as { hidden?: unknown }).hidden, true);
      },
    },
    {
      label: "same key pattern under a different name",
      reason: "conflicting-index",
      indexName: "other_confirmed_slot_index",
      create: () =>
        appointmentsCollection.createIndex(
          { providerId: 1, date: 1, startTime: 1 },
          {
            name: "other_confirmed_slot_index",
            unique: true,
            partialFilterExpression: { status: "confirmed" },
          },
        ),
      verifyUnchanged: async () => {
        const conflicting = await getIndexByName(
          "other_confirmed_slot_index",
        );
        assert.ok(conflicting);
        assert.equal(
          await getIndexByName(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME),
          undefined,
        );
      },
    },
  ];

  for (const [index, scenario] of scenarios.entries()) {
    if (index > 0) {
      await appointmentsCollection.deleteMany({});
      await dropAppointmentIndexesIfPresent();
    }

    await scenario.create();
    await assert.rejects(
      ensureIndexes(),
      (error: unknown) =>
        error instanceof ConfirmedAppointmentIndexSafetyErrorClass &&
        (error as Error & { reason: string }).reason === scenario.reason &&
        error.message.includes(scenario.indexName) &&
        /refusing to modify or replace/i.test(error.message),
    );
    await scenario.verifyUnchanged();
  }
});

test("preflight groups missing and null key components together", async () => {
  const providerA = new ObjectId();
  const docMissingDate = buildAppointmentDoc({
    providerId: providerA,
    startTime: "09:00",
  });
  delete docMissingDate.date;
  const docNullDate = buildAppointmentDoc({
    providerId: providerA,
    startTime: "09:00",
    date: null,
  });

  const docMissingProvider = buildAppointmentDoc({
    date: "2026-12-31",
    startTime: "11:00",
  });
  delete docMissingProvider.providerId;
  const docNullProvider = buildAppointmentDoc({
    providerId: null,
    date: "2026-12-31",
    startTime: "11:00",
  });

  await appointmentsCollection.insertMany([
    docMissingDate,
    docNullDate,
    docMissingProvider,
    docNullProvider,
  ]);

  const audit = await auditConfirmedAppointmentIndexSafety();
  assert.equal(audit.duplicateConfirmedAppointments.length, 2);

  const dateGroup = audit.duplicateConfirmedAppointments.find(
    (group) => group.date === null && group.startTime === "09:00",
  );
  assert.ok(dateGroup);
  assert.equal(dateGroup.count, 2);
  assert.equal(dateGroup.dateType, "null");

  const providerGroup = audit.duplicateConfirmedAppointments.find(
    (group) =>
      group.providerId === null && group.date === "2026-12-31",
  );
  assert.ok(providerGroup);
  assert.equal(providerGroup.count, 2);
  assert.equal(providerGroup.providerIdType, "null");

  await assert.rejects(
    ensureIndexes(),
    (error: unknown) =>
      error instanceof ConfirmedAppointmentIndexSafetyErrorClass &&
      (error as Error & { reason: string }).reason ===
        "duplicate-confirmed-appointments",
  );
  assert.equal(
    await getIndexByName(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME),
    undefined,
  );
});

test("a single missing or empty key field does not block index creation", async () => {
  const providerA = new ObjectId();
  const docMissingDate = buildAppointmentDoc({
    providerId: providerA,
    startTime: "09:00",
  });
  delete docMissingDate.date;
  const docEmptyDate = buildAppointmentDoc({
    providerId: providerA,
    date: "",
    startTime: "09:00",
  });
  const docEmptyStartTime = buildAppointmentDoc({
    providerId: providerA,
    date: "2026-12-31",
    startTime: "",
  });
  await appointmentsCollection.insertMany([
    docMissingDate,
    docEmptyDate,
    docEmptyStartTime,
  ]);

  const audit = await auditConfirmedAppointmentIndexSafety();
  assert.equal(audit.duplicateConfirmedAppointments.length, 0);
  assert.ok(
    audit.diagnosticGroups.some(
      (group) => group.issue === "date:missingOrNull" && group.count === 1,
    ),
  );
  assert.ok(
    audit.diagnosticGroups.some(
      (group) => group.issue === "date:empty" && group.count === 1,
    ),
  );
  assert.ok(
    audit.diagnosticGroups.some(
      (group) => group.issue === "startTime:empty" && group.count === 1,
    ),
  );

  await ensureIndexes();
  const targetIndex = await getIndexByName(
    CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
  );
  assert.ok(targetIndex);
  assert.equal(targetIndex.unique, true);
  assert.equal(await appointmentsCollection.countDocuments({}), 3);
});

test("malformed providerId and unexpected scalar types are serialized safely without crashing the audit", async () => {
  const date = "2026-12-30";
  await appointmentsCollection.insertMany([
    buildAppointmentDoc({
      providerId: "not-an-objectid",
      date,
      startTime: "09:00",
    }),
    buildAppointmentDoc({ providerId: 12345, date, startTime: "10:00" }),
    buildAppointmentDoc({
      providerId: new Date("2026-01-01T00:00:00Z"),
      date,
      startTime: "11:00",
    }),
    buildAppointmentDoc({
      providerId: { nested: "value" },
      date,
      startTime: "12:00",
    }),
  ]);

  const audit = await auditConfirmedAppointmentIndexSafety();
  assert.equal(audit.duplicateConfirmedAppointments.length, 0);
  const unexpected = audit.diagnosticGroups.find(
    (group) => group.issue === "providerId:unexpectedType",
  );
  assert.ok(unexpected);
  assert.equal(unexpected.count, 4);
  assert.equal(unexpected.appointmentIds.length, 4);

  await ensureIndexes();
  assert.ok(
    await getIndexByName(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME),
  );
});

test("duplicate malformed values are detected and serialized safely", async () => {
  const date = "2026-12-30";
  const sharedDate = new Date("2026-01-01T00:00:00Z");
  await appointmentsCollection.insertMany([
    buildAppointmentDoc({
      providerId: "not-an-objectid",
      date,
      startTime: "09:00",
    }),
    buildAppointmentDoc({
      providerId: "not-an-objectid",
      date,
      startTime: "09:00",
    }),
    buildAppointmentDoc({
      providerId: sharedDate,
      date,
      startTime: "10:00",
    }),
    buildAppointmentDoc({
      providerId: sharedDate,
      date,
      startTime: "10:00",
    }),
  ]);

  const audit = await auditConfirmedAppointmentIndexSafety();
  assert.equal(audit.duplicateConfirmedAppointments.length, 2);

  const stringGroup = audit.duplicateConfirmedAppointments.find(
    (group) => group.startTime === "09:00",
  );
  assert.ok(stringGroup);
  assert.equal(stringGroup.providerId, "not-an-objectid");
  assert.equal(stringGroup.providerIdType, "string");
  assert.equal(stringGroup.count, 2);

  const dateGroup = audit.duplicateConfirmedAppointments.find(
    (group) => group.startTime === "10:00",
  );
  assert.ok(dateGroup);
  assert.equal(dateGroup.providerId, sharedDate.toISOString());
  assert.equal(dateGroup.providerIdType, "date");
  assert.equal(dateGroup.count, 2);

  await assert.rejects(
    ensureIndexes(),
    (error: unknown) =>
      error instanceof ConfirmedAppointmentIndexSafetyErrorClass &&
      (error as Error & { reason: string }).reason ===
        "duplicate-confirmed-appointments",
  );
  assert.equal(
    await getIndexByName(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME),
    undefined,
  );
});

test("array/multikey values are reported safely and block index creation", async () => {
  const providerId = new ObjectId();
  const date = "2026-12-30";
  const startTime = "09:00";
  await appointmentsCollection.insertMany([
    buildAppointmentDoc({
      providerId: [providerId],
      date,
      startTime,
    }),
    // This scalar value would collide with the array element under MongoDB
    // multikey unique-index semantics.
    buildAppointmentDoc({ providerId, date, startTime }),
    buildAppointmentDoc({
      providerId: new ObjectId(),
      date,
      startTime: [startTime],
    }),
  ]);

  const audit = await auditConfirmedAppointmentIndexSafety();
  const providerArrayIssue = audit.diagnosticGroups.find(
    (group) => group.issue === "providerId:array",
  );
  assert.ok(providerArrayIssue);
  assert.equal(providerArrayIssue.count, 1);
  assert.equal(providerArrayIssue.appointmentIds.length, 1);

  const startTimeArrayIssue = audit.diagnosticGroups.find(
    (group) => group.issue === "startTime:array",
  );
  assert.ok(startTimeArrayIssue);
  assert.equal(startTimeArrayIssue.count, 1);

  await assert.rejects(
    ensureIndexes(),
    (error: unknown) =>
      error instanceof ConfirmedAppointmentIndexSafetyErrorClass &&
      (error as Error & { reason: string }).reason ===
        "unsafe-multikey-values" &&
      /array\/multikey/i.test(error.message),
  );
  assert.equal(
    await getIndexByName(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME),
    undefined,
  );
  assert.equal(await appointmentsCollection.countDocuments({}), 3);
});

test("rollback cannot release a slot claimed by another request", async () => {
  const slotId = new ObjectId();
  const otherAppointmentId = new ObjectId();
  const ownAppointmentId = new ObjectId();
  await slotsCollection.insertOne({
    _id: slotId,
    status: "booked",
    appointmentId: otherAppointmentId,
    updatedAt: new Date(),
  });

  await rollbackClaimedSlot(slotId, ownAppointmentId);
  let stored = await slotsCollection.findOne({ _id: slotId });
  assert.equal(stored?.status, "booked");
  assert.equal(
    stored?.appointmentId?.toHexString(),
    otherAppointmentId.toHexString(),
  );

  await rollbackClaimedSlot(slotId, otherAppointmentId);
  stored = await slotsCollection.findOne({ _id: slotId });
  assert.equal(stored?.status, "available");
  assert.equal(stored?.appointmentId, null);
});

test("duplicate-key race during index creation produces a clear diagnostic without modifying records", async () => {
  const providerId = new ObjectId();
  const date = "2026-12-30";
  const startTime = "09:00";
  const duplicateDocs = [
    buildAppointmentDoc({ providerId, date, startTime }),
    buildAppointmentDoc({ providerId, date, startTime }),
  ];
  const realAudit = auditConfirmedAppointmentIndexSafety;

  await assert.rejects(
    ensureIndexes({
      auditConfirmedAppointmentIndexSafety: async () => {
        const audit = await realAudit();
        await appointmentsCollection.insertMany(duplicateDocs);
        return audit;
      },
    }),
    (error: unknown) =>
      error instanceof ConfirmedAppointmentIndexSafetyErrorClass &&
      (error as Error & { reason: string }).reason ===
        "index-creation-duplicate-key" &&
      /11000/.test(error.message),
  );

  assert.equal(
    await getIndexByName(CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME),
    undefined,
  );
  assert.equal(await appointmentsCollection.countDocuments({}), 2);
});

test("index definition conflicts during index creation produce a clear diagnostic without automatic repair", async () => {
  const realAudit = auditConfirmedAppointmentIndexSafety;
  const scenarios: Array<{
    label: string;
    createConflictingIndex: () => Promise<string>;
    verifyUnchanged: () => Promise<void>;
  }> = [
    {
      label: "same name with a different partial filter",
      createConflictingIndex: () =>
        appointmentsCollection.createIndex(
          { providerId: 1, date: 1, startTime: 1 },
          {
            name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
            unique: true,
            partialFilterExpression: { status: "pending" },
          },
        ),
      verifyUnchanged: async () => {
        const index = await getIndexByName(
          CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
        );
        assert.ok(index);
        assert.deepEqual(index.partialFilterExpression, {
          status: "pending",
        });
      },
    },
    {
      label: "same name with a different key",
      createConflictingIndex: () =>
        appointmentsCollection.createIndex(
          { providerId: 1, date: 1 },
          {
            name: CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
            unique: true,
            partialFilterExpression: { status: "confirmed" },
          },
        ),
      verifyUnchanged: async () => {
        const index = await getIndexByName(
          CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
        );
        assert.ok(index);
        assert.deepEqual(index.key, { providerId: 1, date: 1 });
      },
    },
  ];

  for (const [index, scenario] of scenarios.entries()) {
    if (index > 0) {
      await appointmentsCollection.deleteMany({});
      await dropAppointmentIndexesIfPresent();
    }

    await assert.rejects(
      ensureIndexes({
        auditConfirmedAppointmentIndexSafety: async () => {
          const audit = await realAudit();
          await scenario.createConflictingIndex();
          return audit;
        },
      }),
      (error: unknown) =>
        error instanceof ConfirmedAppointmentIndexSafetyErrorClass &&
        (error as Error & { reason: string }).reason ===
          "index-creation-definition-conflict" &&
        /MongoDB error (85|86)/.test(error.message),
    );
    await scenario.verifyUnchanged();
  }
});

test("index inspection treats a missing appointments collection as missing index and ensureIndexes initializes it", async () => {
  try {
    await appointmentsCollection.drop();
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    if (code !== 26) throw error;
  }

  const inspection = await inspectConfirmedAppointmentSlotIndex();
  assert.deepEqual(inspection, { status: "missing" });

  await ensureIndexes();
  const targetIndex = await getIndexByName(
    CONFIRMED_APPOINTMENT_SLOT_INDEX_NAME,
  );
  assert.ok(targetIndex);
  assert.deepEqual(targetIndex.key, {
    providerId: 1,
    date: 1,
    startTime: 1,
  });
  assert.equal(targetIndex.unique, true);
  assert.deepEqual(targetIndex.partialFilterExpression, {
    status: "confirmed",
  });
});
