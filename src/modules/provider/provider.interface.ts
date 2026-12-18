import type { ObjectId } from "mongodb";

export const PROVIDER_COLLECTION = "providers";

export type ProviderType = "doctor" | "clinic";
export type VerificationStatus = "pending" | "approved" | "rejected" | "suspended";
export type ConsultationMode = "in-person" | "online";

export interface ProviderStatusEvent {
  status: VerificationStatus;
  changedAt: Date;
  changedBy?: ObjectId;
  note?: string;
}

export interface ProviderDocument {
  _id: ObjectId;
  ownerId: ObjectId;
  providerType: ProviderType;
  name: string;
  slug: string;
  image: string | null;
  bio: string;
  departmentIds: ObjectId[];
  qualifications: string[];
  licenseNumber: string;
  experienceYears: number;
  consultationFee: number;
  location: string;
  address: string | null;
  consultationModes: ConsultationMode[];
  /** For doctors: an approved clinic provider they are affiliated with. */
  clinicId: ObjectId | null;
  /** Supporting credential document URLs. Never uploaded to public image hosts. */
  documentUrls: string[];
  verificationStatus: VerificationStatus;
  rejectionReason: string | null;
  isActive: boolean;
  verifiedAt: Date | null;
  verifiedBy: ObjectId | null;
  suspendedAt: Date | null;
  statusHistory: ProviderStatusEvent[];
  ratingAverage: number;
  ratingCount: number;
  ratingRevision: number;
  ratingUpdatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DepartmentSummaryDTO {
  id: string;
  name: string;
  slug: string;
  icon: string;
}

export interface ClinicSummaryDTO {
  id: string;
  name: string;
  slug: string;
  image: string | null;
}

export interface PublicProviderDTO {
  id: string;
  providerType: ProviderType;
  name: string;
  slug: string;
  image: string | null;
  bio: string;
  departments: DepartmentSummaryDTO[];
  qualifications: string[];
  experienceYears: number;
  consultationFee: number;
  location: string;
  address: string | null;
  consultationModes: ConsultationMode[];
  clinic: ClinicSummaryDTO | null;
  doctorCount?: number;
  ratingAverage: number;
  ratingCount: number;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderStatusEventDTO {
  status: VerificationStatus;
  changedAt: string;
  note: string | null;
}

export interface ProviderProfileDTO extends PublicProviderDTO {
  licenseNumber: string;
  documentUrls: string[];
  verificationStatus: VerificationStatus;
  rejectionReason: string | null;
  isActive: boolean;
  verifiedAt: string | null;
  suspendedAt: string | null;
  statusHistory: ProviderStatusEventDTO[];
}

export interface ProviderOwnerDTO {
  id: string;
  name: string;
  email: string;
  image: string | null;
  approvalStatus: string;
}

export interface AdminProviderDTO extends ProviderProfileDTO {
  owner: ProviderOwnerDTO | null;
}
