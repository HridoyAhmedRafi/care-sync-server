import type { ObjectId } from "mongodb";

export const DEPARTMENT_COLLECTION = "departments";

export interface DepartmentDocument {
  _id: ObjectId;
  name: string;
  /** Lowercased name used to enforce case-insensitive uniqueness. */
  nameKey: string;
  slug: string;
  description: string;
  icon: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface DepartmentDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentWithCountsDTO extends DepartmentDTO {
  doctorCount: number;
  clinicCount: number;
}

export const DEPARTMENT_ICONS = [
  "heart-pulse",
  "brain",
  "baby",
  "sparkles",
  "bone",
  "stethoscope",
  "eye",
  "ear",
  "activity",
  "microscope",
] as const;
