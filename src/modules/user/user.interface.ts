import type { ObjectId } from "mongodb";

export type Role = "admin" | "operator" | "user";
export type AccountType = "patient" | "doctor";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export const USER_COLLECTION = "user";

export interface UserDocument {
  _id: ObjectId | string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
  bio?: string | null;
  phone?: string | null;
  medicalHistory?: string | null;
  role?: Role;
  accountType?: AccountType;
  approvalStatus?: ApprovalStatus;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  bio: string | null;
  phone: string | null;
  role: Role;
  accountType: AccountType;
  approvalStatus: ApprovalStatus;
  emailVerified: boolean;
}

export interface UserProfile extends AuthenticatedUser {
  createdAt?: string;
  updatedAt?: string;
}
