import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId } from "mongodb";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";
import {
  AiInvalidResponseError,
  AiNotConfiguredError,
  AiTimeoutError,
  AiUnavailableError,
} from "./ai.errors.js";
import type {
  AiDepartmentSource,
  AiGenerationInput,
  AiGenerationResult,
  AiServiceDeps,
} from "./ai.interface.js";
import {
  AI_REQUEST_TIMEOUT_MS,
  askHealthAssistant,
} from "./ai.service.js";
import { EMERGENCY_REPLY, MEDICAL_DISCLAIMER } from "./ai.safety.js";
import type { PublicProviderDTO } from "../provider/provider.interface.js";
import type { HealthAssistantRequestInput } from "./ai.validation.js";

const cardiologyId = new ObjectId("64b000000000000000000001");
const neurologyId = new ObjectId("64b000000000000000000002");

const departments: AiDepartmentSource[] = [
  {
    id: cardiologyId.toHexString(),
    name: "Cardiology",
    slug: "cardiology",
    description: "Heart care",
    icon: "heart-pulse",
    doctorCount: 1,
    clinicCount: 0,
  },
  {
    id: neurologyId.toHexString(),
    name: "Neurology",
    slug: "neurology",
    description: "Brain and nerve care",
    icon: "brain",
    doctorCount: 0,
    clinicCount: 0,
  },
];

const realDoctor: PublicProviderDTO = {
  id: new ObjectId("64b000000000000000000010").toHexString(),
  providerType: "doctor",
  name: "Dr. Real Doctor",
  slug: "dr-real-doctor",
  image: null,
  bio: "An approved doctor stored in the CareSync database.",
  departments: [
    {
      id: cardiologyId.toHexString(),
      name: "Cardiology",
      slug: "cardiology",
      icon: "heart-pulse",
    },
  ],
  qualifications: ["MD"],
  experienceYears: 12,
  consultationFee: 120,
  location: "New York",
  address: null,
  consultationModes: ["online"],
  clinic: null,
  ratingAverage: 4.8,
  ratingCount: 20,
  verified: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function makeDeps(
  overrides: Partial<AiServiceDeps> = {},
): AiServiceDeps {
  return {
    listDepartments: async () => departments,
    listDoctorsByDepartmentIds: async () => [realDoctor],
    generate: async () => ({
      reply: "General education only.",
      isEmergency: false,
      recommendedDepartmentSlugs: [],
    }),
    ...overrides,
  };
}

const validInput: HealthAssistantRequestInput = {
  message: "I have had a mild headache for two days.",
};

function assertNoSecretLeak(value: unknown): void {
  const serialized =
    value instanceof Error ? `${value.message} ${value.stack ?? ""}` : JSON.stringify(value);
  if (env.GEMINI_API_KEY) {
    assert.equal(serialized.includes(env.GEMINI_API_KEY), false);
  }
  assert.equal(/api[_-]?key/i.test(serialized), false);
}

test("returns AI guidance separately from real DB-backed recommendations", async () => {
  let receivedInput: AiGenerationInput | undefined;
  let queriedDepartmentIds: ObjectId[] = [];
  let queriedLimit = 0;

  const result = await askHealthAssistant(validInput, {
    listDepartments: async () => departments,
    listDoctorsByDepartmentIds: async (ids, limit) => {
      queriedDepartmentIds = ids;
      queriedLimit = limit;
      return [realDoctor];
    },
    generate: async (input) => {
      receivedInput = input;
      return {
        reply: "Possible causes include tension-type headache. Consult a doctor if it worsens.",
        isEmergency: false,
        recommendedDepartmentSlugs: [
          "cardiology",
          "invented-department",
          "cardiology",
        ],
      };
    },
  });

  assert.ok(receivedInput);
  assert.equal(receivedInput?.message, validInput.message);
  assert.equal(receivedInput?.timeoutMs, AI_REQUEST_TIMEOUT_MS);
  assert.deepEqual(
    receivedInput?.departments.map((department) => department.slug),
    ["cardiology", "neurology"],
  );
  assert.deepEqual(queriedDepartmentIds, [cardiologyId]);
  assert.equal(queriedLimit, 6);

  assert.equal(result.isEmergency, false);
  assert.equal(
    result.reply,
    "Possible causes include tension-type headache. Consult a doctor if it worsens.",
  );
  assert.equal(result.disclaimer, MEDICAL_DISCLAIMER);
  assert.deepEqual(
    result.recommendations.departments.map((department) => department.slug),
    ["cardiology"],
  );
  assert.deepEqual(result.recommendations.doctors, [realDoctor]);
  assertNoSecretLeak(result);
});

test("emergency pre-screen skips Gemini and returns immediate emergency guidance", async () => {
  let generatorCalled = false;
  let departmentsCalled = false;
  let doctorsCalled = false;

  const result = await askHealthAssistant(
    { message: "I have severe chest pain and I can't breathe properly." },
    {
      listDepartments: async () => {
        departmentsCalled = true;
        return departments;
      },
      listDoctorsByDepartmentIds: async () => {
        doctorsCalled = true;
        return [realDoctor];
      },
      generate: async () => {
        generatorCalled = true;
        return {
          reply: "Should never be used",
          isEmergency: false,
          recommendedDepartmentSlugs: ["cardiology"],
        };
      },
    },
  );

  assert.equal(generatorCalled, false);
  assert.equal(departmentsCalled, false);
  assert.equal(doctorsCalled, false);
  assert.equal(result.isEmergency, true);
  assert.equal(result.reply, EMERGENCY_REPLY);
  assert.deepEqual(result.recommendations, { departments: [], doctors: [] });
  assert.equal(result.disclaimer, MEDICAL_DISCLAIMER);
});

test("Gemini-flagged emergency overrides reply and returns no recommendations", async () => {
  let doctorsCalled = false;

  const result = await askHealthAssistant(
    { message: "I feel very unwell today." },
    {
      listDepartments: async () => departments,
      listDoctorsByDepartmentIds: async () => {
        doctorsCalled = true;
        return [realDoctor];
      },
      generate: async () => ({
        reply: "Let us talk about your symptoms. What else do you feel?",
        isEmergency: true,
        recommendedDepartmentSlugs: ["cardiology"],
      }),
    },
  );

  assert.equal(doctorsCalled, false);
  assert.equal(result.isEmergency, true);
  assert.equal(result.reply, EMERGENCY_REPLY);
  assert.deepEqual(result.recommendations, { departments: [], doctors: [] });
});

test("times out hanging Gemini calls with a safe 504 error", async () => {
  await assert.rejects(
    () =>
      askHealthAssistant(validInput, {
        ...makeDeps(),
        timeoutMs: 30,
        generate: () => new Promise<AiGenerationResult>(() => {}),
      }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.statusCode, 504);
      assert.match(error.message, /took too long/i);
      assertNoSecretLeak(error);
      return true;
    },
  );
});

test("maps Gemini timeout, unconfigured, unavailable and invalid failures safely", async () => {
  const cases: Array<{
    error: Error;
    status: number;
    message: RegExp;
  }> = [
    {
      error: new AiTimeoutError(),
      status: 504,
      message: /took too long/i,
    },
    {
      error: new AiNotConfiguredError(),
      status: 503,
      message: /not configured/i,
    },
    {
      error: new AiUnavailableError(),
      status: 503,
      message: /temporarily unavailable/i,
    },
    {
      error: new AiInvalidResponseError(),
      status: 502,
      message: /invalid response/i,
    },
  ];

  for (const testCase of cases) {
    await assert.rejects(
      () =>
        askHealthAssistant(validInput, {
          ...makeDeps(),
          generate: async () => {
            throw testCase.error;
          },
        }),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.statusCode, testCase.status);
        assert.match(error.message, testCase.message);
        assertNoSecretLeak(error);
        return true;
      },
    );
  }
});

test("rejects malformed or extra fabricated fields from Gemini output", async () => {
  await assert.rejects(
    () =>
      askHealthAssistant(validInput, {
        ...makeDeps(),
        generate: async () =>
          ({
            reply: "See Dr. Invented at 123 Fake Street.",
            isEmergency: false,
            recommendedDepartmentSlugs: ["cardiology"],
            doctors: [
              { name: "Dr. Invented", consultationFee: 1, verified: true },
            ],
          }) as unknown as AiGenerationResult,
      }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.statusCode, 502);
      assert.match(error.message, /invalid response/i);
      assertNoSecretLeak(error);
      return true;
    },
  );

  await assert.rejects(
    () =>
      askHealthAssistant(validInput, {
        ...makeDeps(),
        generate: async () => ({
          reply: "   ",
          isEmergency: false,
          recommendedDepartmentSlugs: [],
        }),
      }),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.statusCode, 502);
      return true;
    },
  );
});

test("sanitizes history and never forwards empty entries", async () => {
  let receivedInput: AiGenerationInput | undefined;
  await askHealthAssistant(
    {
      message: "  Follow-up question  ",
      history: [
        { role: "user", content: "  Hello\u0000 there  " },
        { role: "assistant", content: "\u0001\u0002" },
      ],
    },
    makeDeps({
      generate: async (input) => {
        receivedInput = input;
        return {
          reply: "A safe general reply.",
          isEmergency: false,
          recommendedDepartmentSlugs: [],
        };
      },
    }),
  );

  assert.ok(receivedInput);
  assert.equal(receivedInput?.message, "Follow-up question");
  assert.deepEqual(receivedInput?.history, [
    { role: "user", content: "Hello there" },
  ]);
});
