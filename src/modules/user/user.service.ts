import { ObjectId, type Collection, type Document } from "mongodb";
import { getDatabase } from "../../config/database.js";
import {
  USER_COLLECTION,
  type AccountType,
  type ApprovalStatus,
  type AuthenticatedUser,
  type Role,
  type UserDocument,
  type UserProfile,
} from "./user.interface.js";

const ROLES: readonly Role[] = ["admin", "operator", "user"];
const ACCOUNT_TYPES: readonly AccountType[] = ["patient", "doctor"];
const APPROVAL_STATUSES: readonly ApprovalStatus[] = ["pending", "approved", "rejected"];

function normalizeRole(value: unknown): Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value)
    ? (value as Role)
    : "user";
}

function normalizeAccountType(value: unknown): AccountType {
  return typeof value === "string" &&
    (ACCOUNT_TYPES as readonly string[]).includes(value)
    ? (value as AccountType)
    : "patient";
}

function normalizeApprovalStatus(value: unknown): ApprovalStatus {
  return typeof value === "string" &&
    (APPROVAL_STATUSES as readonly string[]).includes(value)
    ? (value as ApprovalStatus)
    : "approved";
}

function toIdString(id: ObjectId | string): string {
  return typeof id === "string" ? id : id.toHexString();
}

export function usersCollection(): Collection<UserDocument> {
  return getDatabase().collection<UserDocument>(USER_COLLECTION);
}

export function toAuthenticatedUser(user: UserDocument): AuthenticatedUser {
  return {
    id: toIdString(user._id),
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    bio: user.bio ?? null,
    phone: user.phone ?? null,
    role: normalizeRole(user.role),
    accountType: normalizeAccountType(user.accountType),
    approvalStatus: normalizeApprovalStatus(user.approvalStatus),
    emailVerified: Boolean(user.emailVerified),
  };
}

export function toUserProfile(user: UserDocument): UserProfile {
  return {
    ...toAuthenticatedUser(user),
    ...(user.createdAt ? { createdAt: user.createdAt.toISOString() } : {}),
    ...(user.updatedAt ? { updatedAt: user.updatedAt.toISOString() } : {}),
  };
}

export async function hasActiveSession(
  sessionId: string,
  userId: string,
): Promise<boolean> {
  if (!ObjectId.isValid(sessionId) || !ObjectId.isValid(userId)) return false;

  const session = await getDatabase()
    .collection<Document>("session")
    .findOne({
      _id: new ObjectId(sessionId),
      userId: new ObjectId(userId),
    });

  if (!session) return false;

  const expiresAt = session.expiresAt;
  if (expiresAt instanceof Date && expiresAt.getTime() <= Date.now()) {
    return false;
  }

  return true;
}

export async function findUserById(id: string): Promise<UserDocument | null> {
  if (!ObjectId.isValid(id)) return null;
  return usersCollection().findOne({ _id: new ObjectId(id) });
}

export async function findUserByEmail(email: string): Promise<UserDocument | null> {
  return usersCollection().findOne({
    email: { $regex: `^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" },
  });
}

export async function updateUserById(
  id: string,
  updates: Partial<UserDocument>,
): Promise<UserDocument | null> {
  if (!ObjectId.isValid(id)) return null;
  return usersCollection().findOneAndUpdate(
    { _id: new ObjectId(id) },
    { $set: { ...updates, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
}

export async function updateOwnProfileById(
  id: string,
  updates: Pick<Partial<UserDocument>, "name" | "image" | "bio" | "phone">,
): Promise<UserDocument | null> {
  if (!ObjectId.isValid(id)) return null;
  return usersCollection().findOneAndUpdate(
    { _id: new ObjectId(id) },
    {
      $set: {
        ...updates,
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
}
