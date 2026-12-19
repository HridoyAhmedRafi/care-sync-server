import type { ObjectId } from "mongodb";
import type { PublicProviderDTO } from "../provider/provider.interface.js";

export type AiChatRole = "user" | "assistant";

export interface AiChatHistoryMessage {
  role: AiChatRole;
  content: string;
}

export interface AiDepartmentCatalogEntry {
  slug: string;
  name: string;
}

export interface AiGenerationInput {
  message: string;
  history: AiChatHistoryMessage[];
  departments: AiDepartmentCatalogEntry[];
  timeoutMs: number;
}

export interface AiGenerationResult {
  reply: string;
  isEmergency: boolean;
  recommendedDepartmentSlugs: string[];
}

export type AiGenerator = (input: AiGenerationInput) => Promise<AiGenerationResult>;

export interface AiDepartmentSource {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  doctorCount: number;
  clinicCount: number;
}

export interface AiDepartmentRecommendationDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  doctorCount: number;
  clinicCount: number;
}

export interface AiHealthAssistantResponseDTO {
  reply: string;
  isEmergency: boolean;
  recommendations: {
    departments: AiDepartmentRecommendationDTO[];
    doctors: PublicProviderDTO[];
  };
  disclaimer: string;
}

export interface AiServiceDeps {
  generate?: AiGenerator;
  listDepartments?: () => Promise<AiDepartmentSource[]>;
  listDoctorsByDepartmentIds?: (
    departmentIds: ObjectId[],
    limit: number,
  ) => Promise<PublicProviderDTO[]>;
  timeoutMs?: number;
}
