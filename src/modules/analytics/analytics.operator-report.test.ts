import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { ObjectId } from "mongodb";
import {
  startTestEnvironment,
  type TestEnvironment,
} from "../../test/testEnvironment.js";

let env: TestEnvironment;
let apiServer: Server;
let apiBaseUrl: string;

async function requestAnalytics(
  token: string | undefined,
  query = "",
): Promise<{
  status: number;
  body: {
    success: boolean;
    message?: string;
    data?: Record<string, unknown>;
  };
  cacheControl: string | null;
}> {
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(
    `${apiBaseUrl}/api/analytics/operator${query}`,
    { headers },
  );
  const body = (await response.json()) as {
    success: boolean;
    message?: string;
    data?: Record<string, unknown>;
  };
  return {
    status: response.status,
    body,
    cacheControl: response.headers.get("cache-control"),
  };
}

async function seedProvider(input: {
  ownerId?: ObjectId;
  providerType: "doctor" | "clinic";
  name: string;
  clinicId?: ObjectId | null;
  verificationStatus?: "pending" | "approved" | "rejected" | "suspended";
  isActive?: boolean;
}): Promise<ObjectId> {
  const _id = new ObjectId();
  const now = new Date();
  await env.db.collection("providers").insertOne({
    _id,
    ownerId: input.ownerId ?? new ObjectId(),
    providerType: input.providerType,
    name: input.name,
    slug: `${input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${_id
      .toHexString()
      .slice(-6)}`,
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
    clinicId: input.clinicId ?? null,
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
  return _id;
}

async function seedAppointment(input: {
  providerId: ObjectId;
  startAt: Date;
  status?: string;
}): Promise<ObjectId> {
  const _id = new ObjectId();
  await env.db.collection("appointments").insertOne({
    _id,
    code: `TEST-${_id.toHexString()}`,
    slotId: new ObjectId(),
    symptoms: null,
    patientId: new ObjectId(),
    providerId: input.providerId,
    providerOwnerId: new ObjectId(),
    providerName: "Test Provider",
    providerSlug: "test-provider",
    providerType: "doctor",
    providerImage: null,
    departmentId: null,
    departmentName: null,
    clinicId: null,
    clinicName: null,
    date: input.startAt.toISOString().slice(0, 10),
    startTime: "10:00",
    endTime: "10:30",
    startAt: input.startAt,
    endAt: new Date(input.startAt.getTime() + 30 * 60 * 1000),
    mode: "in-person",
    consultationFee: 50,
    status: input.status ?? "confirmed",
    paymentStatus: "paid",
    paymentDeadline: null,
    paidAt: input.startAt,
    latestTransactionId: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    statusHistory: [],
    createdAt: input.startAt,
    updatedAt: input.startAt,
  });
  return _id;
}

async function seedTransaction(input: {
  appointmentId: ObjectId;
  providerId: ObjectId;
  amount: number;
  status: string;
  paidAt: Date;
}): Promise<void> {
  await env.db.collection("transactions").insertOne({
    _id: new ObjectId(),
    code: `TX-${new ObjectId().toHexString()}`,
    appointmentId: input.appointmentId,
    appointmentCode: "TEST",
    slotId: new ObjectId(),
    patientId: new ObjectId(),
    providerId: input.providerId,
    providerName: "Test Provider",
    amount: input.amount,
    amountCents: input.amount * 100,
    currency: "usd",
    status: input.status,
    active: false,
    stripeCheckoutSessionId: null,
    checkoutUrl: null,
    stripePaymentIntentId: null,
    stripeEventId: null,
    failureReason: null,
    paymentDeadline: input.paidAt,
    createdAt: input.paidAt,
    updatedAt: input.paidAt,
    paidAt: input.paidAt,
    failedAt: null,
    expiredAt: null,
  });
}

async function seedReview(input: {
  doctorId: ObjectId;
  rating: number;
  isVisible: boolean;
  createdAt: Date;
}): Promise<void> {
  await env.db.collection("reviews").insertOne({
    _id: new ObjectId(),
    appointmentId: new ObjectId(),
    appointmentCode: "TEST",
    doctorId: input.doctorId,
    doctorName: "Test Doctor",
    clinicId: null,
    patientId: new ObjectId(),
    rating: input.rating,
    comment: null,
    isVisible: input.isVisible,
    moderatedBy: null,
    moderatedAt: null,
    moderationReason: null,
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    editedAt: null,
  });
}

before(async () => {
  env = await startTestEnvironment();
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
    env.db.collection("providers").deleteMany({}),
    env.db.collection("appointments").deleteMany({}),
    env.db.collection("transactions").deleteMany({}),
    env.db.collection("reviews").deleteMany({}),
  ]);
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    apiServer.close((error) => (error ? reject(error) : resolve()));
  });
  await env.close();
});

test("GET /api/analytics/operator enforces authentication, operator role and approval", async () => {
  const unauthenticated = await requestAnalytics(undefined);
  assert.equal(unauthenticated.status, 401);

  const patient = await env.createAuthUser({ role: "user" });
  const patientResponse = await requestAnalytics(patient.token);
  assert.equal(patientResponse.status, 403);

  const admin = await env.createAuthUser({ role: "admin" });
  const adminResponse = await requestAnalytics(admin.token);
  assert.equal(adminResponse.status, 403);

  const pendingOperator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "pending",
  });
  const pendingResponse = await requestAnalytics(pendingOperator.token);
  assert.equal(pendingResponse.status, 403);

  const rejectedOperator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "rejected",
  });
  const rejectedResponse = await requestAnalytics(rejectedOperator.token);
  assert.equal(rejectedResponse.status, 403);

  // Approved operator account without an approved/active provider profile.
  const unapprovedProviderOperator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  await seedProvider({
    ownerId: unapprovedProviderOperator.userId,
    providerType: "doctor",
    name: "Pending Doctor",
    verificationStatus: "pending",
    isActive: true,
  });
  const unapprovedProviderResponse = await requestAnalytics(
    unapprovedProviderOperator.token,
  );
  assert.equal(unapprovedProviderResponse.status, 403);

  const approvedOperator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  await seedProvider({
    ownerId: approvedOperator.userId,
    providerType: "doctor",
    name: "Approved Doctor",
    verificationStatus: "approved",
    isActive: true,
  });
  const approvedResponse = await requestAnalytics(
    approvedOperator.token,
    "?range=year",
  );
  assert.equal(approvedResponse.status, 200);
  assert.equal(approvedResponse.body.success, true);
  assert.equal(approvedResponse.cacheControl, "no-store");
});

test("doctor operator sees only own scoped revenue, monthly volume and visible ratings", async () => {
  const operator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const ownProviderId = await seedProvider({
    ownerId: operator.userId,
    providerType: "doctor",
    name: "Dr Own",
    verificationStatus: "approved",
    isActive: true,
  });
  const otherProviderId = await seedProvider({
    providerType: "doctor",
    name: "Dr Other",
  });

  const janAppointment = await seedAppointment({
    providerId: ownProviderId,
    startAt: new Date("2026-01-20T10:00:00.000Z"),
  });
  const febAppointment1 = await seedAppointment({
    providerId: ownProviderId,
    startAt: new Date("2026-02-05T10:00:00.000Z"),
  });
  await seedAppointment({
    providerId: ownProviderId,
    startAt: new Date("2026-02-20T10:00:00.000Z"),
  });
  await seedAppointment({
    providerId: ownProviderId,
    startAt: new Date("2026-03-01T10:00:00.000Z"),
  });
  await seedAppointment({
    providerId: ownProviderId,
    startAt: new Date("2026-03-20T10:00:00.000Z"), // outside range
  });
  await seedAppointment({
    providerId: otherProviderId,
    startAt: new Date("2026-02-10T10:00:00.000Z"),
  });

  await seedTransaction({
    appointmentId: janAppointment,
    providerId: ownProviderId,
    amount: 100,
    status: "paid",
    paidAt: new Date("2026-01-21T10:00:00.000Z"),
  });
  // Duplicate paid record for the same appointment must be deduplicated.
  await seedTransaction({
    appointmentId: janAppointment,
    providerId: ownProviderId,
    amount: 100,
    status: "paid",
    paidAt: new Date("2026-01-22T10:00:00.000Z"),
  });
  await seedTransaction({
    appointmentId: febAppointment1,
    providerId: ownProviderId,
    amount: 50,
    status: "paid",
    paidAt: new Date("2026-02-06T10:00:00.000Z"),
  });
  await seedTransaction({
    appointmentId: febAppointment1,
    providerId: ownProviderId,
    amount: 999,
    status: "failed",
    paidAt: new Date("2026-02-07T10:00:00.000Z"),
  });
  await seedTransaction({
    appointmentId: febAppointment1,
    providerId: ownProviderId,
    amount: 70,
    status: "paid",
    paidAt: new Date("2026-04-01T10:00:00.000Z"), // outside range
  });
  await seedTransaction({
    appointmentId: febAppointment1,
    providerId: otherProviderId,
    amount: 500,
    status: "paid",
    paidAt: new Date("2026-02-10T10:00:00.000Z"),
  });

  await seedReview({
    doctorId: ownProviderId,
    rating: 5,
    isVisible: true,
    createdAt: new Date("2026-01-25T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: ownProviderId,
    rating: 3,
    isVisible: true,
    createdAt: new Date("2026-02-15T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: ownProviderId,
    rating: 1,
    isVisible: false,
    createdAt: new Date("2026-02-16T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: ownProviderId,
    rating: 1,
    isVisible: true,
    createdAt: new Date("2026-04-01T10:00:00.000Z"), // outside range
  });
  await seedReview({
    doctorId: otherProviderId,
    rating: 1,
    isVisible: true,
    createdAt: new Date("2026-02-10T10:00:00.000Z"),
  });

  const response = await requestAnalytics(
    operator.token,
    "?range=custom&from=2026-01-15&to=2026-03-10",
  );
  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.cacheControl, "no-store");

  const data = response.body.data as {
    scope: { providerId: string; providerType: string };
    totalRevenue: number;
    currency: string;
    paidPayments: number;
    monthlyAppointmentVolume: Array<{ month: string; appointments: number }>;
    ratingsByDoctor: Array<{
      doctorId: string;
      doctorName: string;
      averageRating: number;
      totalReviews: number;
    }>;
  };

  assert.equal(data.scope.providerId, ownProviderId.toHexString());
  assert.equal(data.scope.providerType, "doctor");
  assert.equal(data.totalRevenue, 150);
  assert.equal(data.paidPayments, 2);
  assert.equal(data.currency, "usd");
  assert.deepEqual(data.monthlyAppointmentVolume, [
    { month: "2026-01", appointments: 1 },
    { month: "2026-02", appointments: 2 },
    { month: "2026-03", appointments: 1 },
  ]);
  assert.deepEqual(data.ratingsByDoctor, [
    {
      doctorId: ownProviderId.toHexString(),
      doctorName: "Dr Own",
      averageRating: 4,
      totalReviews: 2,
    },
  ]);
});

test("clinic operator sees only affiliated approved and active doctors' ratings", async () => {
  const operator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const clinicProviderId = await seedProvider({
    ownerId: operator.userId,
    providerType: "clinic",
    name: "CareSync Clinic",
    verificationStatus: "approved",
    isActive: true,
  });

  const approvedActiveA = await seedProvider({
    providerType: "doctor",
    name: "Dr A",
    clinicId: clinicProviderId,
    verificationStatus: "approved",
    isActive: true,
  });
  const approvedActiveB = await seedProvider({
    providerType: "doctor",
    name: "Dr B",
    clinicId: clinicProviderId,
    verificationStatus: "approved",
    isActive: true,
  });
  const pendingDoctor = await seedProvider({
    providerType: "doctor",
    name: "Dr Pending",
    clinicId: clinicProviderId,
    verificationStatus: "pending",
    isActive: true,
  });
  const inactiveDoctor = await seedProvider({
    providerType: "doctor",
    name: "Dr Inactive",
    clinicId: clinicProviderId,
    verificationStatus: "approved",
    isActive: false,
  });
  const unaffiliatedDoctor = await seedProvider({
    providerType: "doctor",
    name: "Dr Unaffiliated",
    clinicId: null,
    verificationStatus: "approved",
    isActive: true,
  });

  await seedReview({
    doctorId: approvedActiveA,
    rating: 4,
    isVisible: true,
    createdAt: new Date("2026-02-01T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: approvedActiveA,
    rating: 5,
    isVisible: true,
    createdAt: new Date("2026-02-02T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: approvedActiveA,
    rating: 1,
    isVisible: false,
    createdAt: new Date("2026-02-03T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: pendingDoctor,
    rating: 5,
    isVisible: true,
    createdAt: new Date("2026-02-04T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: inactiveDoctor,
    rating: 5,
    isVisible: true,
    createdAt: new Date("2026-02-05T10:00:00.000Z"),
  });
  await seedReview({
    doctorId: unaffiliatedDoctor,
    rating: 5,
    isVisible: true,
    createdAt: new Date("2026-02-06T10:00:00.000Z"),
  });

  const clinicAppointment = await seedAppointment({
    providerId: clinicProviderId,
    startAt: new Date("2026-02-10T10:00:00.000Z"),
  });
  await seedTransaction({
    appointmentId: clinicAppointment,
    providerId: clinicProviderId,
    amount: 200,
    status: "paid",
    paidAt: new Date("2026-02-10T11:00:00.000Z"),
  });
  const otherAppointment = await seedAppointment({
    providerId: unaffiliatedDoctor,
    startAt: new Date("2026-02-11T10:00:00.000Z"),
  });
  await seedTransaction({
    appointmentId: otherAppointment,
    providerId: unaffiliatedDoctor,
    amount: 900,
    status: "paid",
    paidAt: new Date("2026-02-11T11:00:00.000Z"),
  });

  const response = await requestAnalytics(
    operator.token,
    "?range=custom&from=2026-02-01&to=2026-02-28",
  );
  assert.equal(response.status, 200);

  const data = response.body.data as {
    totalRevenue: number;
    monthlyAppointmentVolume: Array<{ month: string; appointments: number }>;
    ratingsByDoctor: Array<{
      doctorId: string;
      doctorName: string;
      averageRating: number;
      totalReviews: number;
    }>;
  };

  assert.equal(data.totalRevenue, 200);
  assert.deepEqual(data.monthlyAppointmentVolume, [
    { month: "2026-02", appointments: 1 },
  ]);
  assert.deepEqual(data.ratingsByDoctor, [
    {
      doctorId: approvedActiveA.toHexString(),
      doctorName: "Dr A",
      averageRating: 4.5,
      totalReviews: 2,
    },
    {
      doctorId: approvedActiveB.toHexString(),
      doctorName: "Dr B",
      averageRating: 0,
      totalReviews: 0,
    },
  ]);
  const returnedIds = data.ratingsByDoctor.map((item) => item.doctorId);
  assert.ok(!returnedIds.includes(pendingDoctor.toHexString()));
  assert.ok(!returnedIds.includes(inactiveDoctor.toHexString()));
  assert.ok(!returnedIds.includes(unaffiliatedDoctor.toHexString()));
});

test("monthly appointment volume respects selected range presets and keeps the 30d default", async () => {
  const operator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const providerId = await seedProvider({
    ownerId: operator.userId,
    providerType: "doctor",
    name: "Dr Range",
  });

  const now = new Date();
  const year = now.getUTCFullYear();
  const seededDates = [
    new Date(Date.UTC(year, 0, 15, 10, 0, 0)),
    new Date(Date.UTC(year, 1, 15, 10, 0, 0)),
    new Date(Date.UTC(year, 2, 15, 10, 0, 0)),
  ];
  for (const startAt of seededDates) {
    await seedAppointment({ providerId, startAt });
  }

  const yearResponse = await requestAnalytics(operator.token, "?range=year");
  assert.equal(yearResponse.status, 200);
  const yearData = yearResponse.body.data as {
    range: { preset: string; from: string; to: string };
    monthlyAppointmentVolume: Array<{ month: string; appointments: number }>;
  };
  assert.equal(yearData.range.preset, "year");
  assert.equal(yearData.range.from, `${year}-01-01`);
  assert.equal(yearData.range.to, `${year}-12-31`);
  assert.equal(yearData.monthlyAppointmentVolume.length, 12);
  const expectedByMonth = new Map<string, number>();
  for (const startAt of seededDates) {
    const key = `${startAt.getUTCFullYear()}-${String(
      startAt.getUTCMonth() + 1,
    ).padStart(2, "0")}`;
    expectedByMonth.set(key, (expectedByMonth.get(key) ?? 0) + 1);
  }
  for (const point of yearData.monthlyAppointmentVolume) {
    assert.equal(point.appointments, expectedByMonth.get(point.month) ?? 0);
  }

  // Default remains the existing 30d preset.
  const defaultResponse = await requestAnalytics(operator.token);
  assert.equal(defaultResponse.status, 200);
  const defaultData = defaultResponse.body.data as {
    range: { preset: string; days: number };
    monthlyAppointmentVolume: Array<{ month: string; appointments: number }>;
  };
  assert.equal(defaultData.range.preset, "30d");
  assert.equal(defaultData.range.days, 30);
  assert.ok(defaultData.monthlyAppointmentVolume.length >= 1);

  // Every existing range option remains accepted.
  const customResponse = await requestAnalytics(
    operator.token,
    "?range=custom&from=2026-01-01&to=2026-01-31",
  );
  assert.equal(customResponse.status, 200);
  for (const preset of ["today", "7d", "30d", "month", "year"]) {
    const response = await requestAnalytics(
      operator.token,
      `?range=${preset}`,
    );
    assert.equal(response.status, 200);
    assert.equal(
      (response.body.data as { range: { preset: string } }).range.preset,
      preset,
    );
  }

  const invalidResponse = await requestAnalytics(
    operator.token,
    "?range=custom&from=2026-01-01",
  );
  assert.equal(invalidResponse.status, 400);
});

test("empty analytics returns zero revenue, zero-filled monthly volume and zero ratings", async () => {
  const doctorOperator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  const doctorProviderId = await seedProvider({
    ownerId: doctorOperator.userId,
    providerType: "doctor",
    name: "Dr Empty",
  });

  const doctorResponse = await requestAnalytics(
    doctorOperator.token,
    "?range=year",
  );
  assert.equal(doctorResponse.status, 200);
  const doctorData = doctorResponse.body.data as {
    totalRevenue: number;
    paidPayments: number;
    monthlyAppointmentVolume: Array<{ month: string; appointments: number }>;
    ratingsByDoctor: Array<{
      doctorId: string;
      doctorName: string;
      averageRating: number;
      totalReviews: number;
    }>;
  };
  assert.equal(doctorData.totalRevenue, 0);
  assert.equal(doctorData.paidPayments, 0);
  assert.equal(doctorData.monthlyAppointmentVolume.length, 12);
  assert.ok(
    doctorData.monthlyAppointmentVolume.every(
      (point) => point.appointments === 0,
    ),
  );
  assert.deepEqual(doctorData.ratingsByDoctor, [
    {
      doctorId: doctorProviderId.toHexString(),
      doctorName: "Dr Empty",
      averageRating: 0,
      totalReviews: 0,
    },
  ]);

  const clinicOperator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  await seedProvider({
    ownerId: clinicOperator.userId,
    providerType: "clinic",
    name: "Empty Clinic",
  });

  const clinicResponse = await requestAnalytics(
    clinicOperator.token,
    "?range=year",
  );
  assert.equal(clinicResponse.status, 200);
  const clinicData = clinicResponse.body.data as {
    totalRevenue: number;
    ratingsByDoctor: unknown[];
  };
  assert.equal(clinicData.totalRevenue, 0);
  assert.deepEqual(clinicData.ratingsByDoctor, []);
});

test("existing /api/v1/operator/analytics/overview endpoint remains available", async () => {
  const operator = await env.createAuthUser({
    role: "operator",
    approvalStatus: "approved",
  });
  await seedProvider({
    ownerId: operator.userId,
    providerType: "doctor",
    name: "Dr Overview",
  });

  const response = await fetch(
    `${apiBaseUrl}/api/v1/operator/analytics/overview?range=30d`,
    { headers: { authorization: `Bearer ${operator.token}` } },
  );
  assert.equal(response.status, 200);
  const body = (await response.json()) as {
    success: boolean;
    data: { summary: { totalRevenue: number }; appointmentTrend: unknown[] };
  };
  assert.equal(body.success, true);
  assert.equal(body.data.summary.totalRevenue, 0);
  assert.ok(Array.isArray(body.data.appointmentTrend));
});
