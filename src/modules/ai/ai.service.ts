import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { listActiveDepartmentsWithCounts } from "../department/department.service.js";
import type { PublicProviderDTO } from "../provider/provider.interface.js";
import { listPublicDoctorsByDepartmentIds } from "../provider/provider.service.js";
import {
  AiInvalidResponseError,
  AiNotConfiguredError,
  AiTimeoutError,
  AiUnavailableError,
} from "./ai.errors.js";
import { generateGeminiHealthResponse } from "./ai.gemini.js";
import type {
  AiDepartmentSource,
  AiHealthAssistantResponseDTO,
  AiServiceDeps,
} from "./ai.interface.js";
import {
  detectEmergency,
  EMERGENCY_REPLY,
  MEDICAL_DISCLAIMER,
  sanitizeAssistantReply,
  sanitizePlainText,
} from "./ai.safety.js";
import {
  geminiHealthResponseSchema,
  type HealthAssistantRequestInput,
} from "./ai.validation.js";

export const AI_REQUEST_TIMEOUT_MS = 25_000;
export const AI_MAX_RECOMMENDED_DEPARTMENTS = 3;
export const AI_MAX_RECOMMENDED_DOCTORS = 6;

const UNAVAILABLE_MESSAGE =
  "The AI Health Assistant is temporarily unavailable. Please try again shortly.";

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  const safeTimeout = Math.max(1, timeoutMs);
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new AiTimeoutError());
    }, safeTimeout);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function buildEmergencyResponse(): AiHealthAssistantResponseDTO {
  return {
    reply: EMERGENCY_REPLY,
    isEmergency: true,
    recommendations: {
      departments: [],
      doctors: [],
    },
    disclaimer: MEDICAL_DISCLAIMER,
  };
}

function mapGenerationError(error: unknown): ApiError {
  if (error instanceof AiTimeoutError) {
    return new ApiError(
      504,
      "The AI Health Assistant took too long to respond. Please try again.",
    );
  }
  if (error instanceof AiNotConfiguredError) {
    return new ApiError(
      503,
      "The AI Health Assistant is not configured yet. Please try again later.",
    );
  }
  if (error instanceof AiInvalidResponseError) {
    return new ApiError(
      502,
      "The AI Health Assistant returned an invalid response. Please try again.",
    );
  }
  if (error instanceof AiUnavailableError) {
    return new ApiError(503, UNAVAILABLE_MESSAGE);
  }
  return new ApiError(503, UNAVAILABLE_MESSAGE);
}

/**
 * Stateless orchestration for the AI Health Assistant. AI guidance is kept
 * separate from database-backed department/doctor recommendations, and only
 * active departments and approved+active doctors are returned.
 */
export async function askHealthAssistant(
  input: HealthAssistantRequestInput,
  deps: AiServiceDeps = {},
): Promise<AiHealthAssistantResponseDTO> {
  const message = sanitizePlainText(input.message);
  if (!message) {
    throw new ApiError(400, "Enter a health question or concern.");
  }

  const history = (input.history ?? [])
    .map((item) => ({
      role: item.role,
      content: sanitizePlainText(item.content),
    }))
    .filter((item) => item.content.length > 0);

  // Deterministic emergency pre-screen: do not call Gemini or return
  // recommendations/follow-up questions for likely emergencies.
  if (detectEmergency(message)) {
    return buildEmergencyResponse();
  }

  const listDepartments =
    deps.listDepartments ?? listActiveDepartmentsWithCounts;
  const listDoctorsByDepartmentIds =
    deps.listDoctorsByDepartmentIds ?? listPublicDoctorsByDepartmentIds;
  const generate = deps.generate ?? generateGeminiHealthResponse;
  const timeoutMs = deps.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;

  const departments = await listDepartments();
  const departmentBySlug = new Map(
    departments.map((department) => [department.slug.toLowerCase(), department]),
  );

  let generationResult: unknown;
  try {
    generationResult = await withTimeout(
      generate({
        message,
        history,
        departments: departments.map((department) => ({
          slug: department.slug,
          name: department.name,
        })),
        timeoutMs,
      }),
      timeoutMs,
    );
  } catch (error) {
    throw mapGenerationError(error);
  }

  const validated = geminiHealthResponseSchema.safeParse(generationResult);
  if (!validated.success) {
    throw new ApiError(
      502,
      "The AI Health Assistant returned an invalid response. Please try again.",
    );
  }

  if (validated.data.isEmergency) {
    return buildEmergencyResponse();
  }

  const reply = sanitizeAssistantReply(validated.data.reply);
  if (!reply) {
    throw new ApiError(
      502,
      "The AI Health Assistant returned an invalid response. Please try again.",
    );
  }

  const selectedSlugs = Array.from(
    new Set(
      validated.data.recommendedDepartmentSlugs.map((slug) =>
        slug.trim().toLowerCase(),
      ),
    ),
  );
  const selectedDepartments: AiDepartmentSource[] = [];
  for (const slug of selectedSlugs) {
    const department = departmentBySlug.get(slug);
    if (!department) continue;
    selectedDepartments.push(department);
    if (selectedDepartments.length >= AI_MAX_RECOMMENDED_DEPARTMENTS) break;
  }

  let doctors: PublicProviderDTO[] = [];
  if (selectedDepartments.length > 0) {
    const departmentIds = selectedDepartments
      .map((department) => department.id)
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));
    if (departmentIds.length > 0) {
      doctors = await listDoctorsByDepartmentIds(
        departmentIds,
        AI_MAX_RECOMMENDED_DOCTORS,
      );
    }
  }

  return {
    reply,
    isEmergency: false,
    recommendations: {
      departments: selectedDepartments.map((department) => ({
        id: department.id,
        name: department.name,
        slug: department.slug,
        description: department.description,
        icon: department.icon,
        doctorCount: department.doctorCount,
        clinicCount: department.clinicCount,
      })),
      doctors,
    },
    disclaimer: MEDICAL_DISCLAIMER,
  };
}
