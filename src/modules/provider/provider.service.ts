import { ObjectId, type Filter, type Sort } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId, toObjectIdOrNull } from "../../utils/objectId.js";
import {
  buildPaginationMeta,
  escapeRegex,
  type PaginationMeta,
} from "../../utils/pagination.js";
import {
  assertActiveDepartmentIds,
  findActiveDepartmentBySlug,
  findDepartmentsByIds,
} from "../department/department.service.js";
import type { DepartmentDocument } from "../department/department.interface.js";
import { updateUserById, usersCollection } from "../user/user.service.js";
import type { UserDocument } from "../user/user.interface.js";
import { providersCollection } from "./provider.model.js";
import type {
  AdminProviderDTO,
  ClinicSummaryDTO,
  DepartmentSummaryDTO,
  ProviderDocument,
  ProviderOwnerDTO,
  ProviderProfileDTO,
  ProviderType,
  PublicProviderDTO,
  VerificationStatus,
} from "./provider.interface.js";
import type {
  AdminProviderListQuery,
  CreateProviderInput,
  PublicProviderListQuery,
  UpdateProviderInput,
} from "./provider.validation.js";

type ProviderSort = PublicProviderListQuery["sort"];
type ProviderReviewAction = "approve" | "reject" | "suspend" | "reactivate";

const PUBLIC_FILTER: Filter<ProviderDocument> = {
  verificationStatus: "approved",
  isActive: true,
};

const SORT_MAP: Record<ProviderSort, Sort> = {
  relevance: { experienceYears: -1, createdAt: -1, _id: 1 },
  fee_asc: { consultationFee: 1, createdAt: -1, _id: 1 },
  fee_desc: { consultationFee: -1, createdAt: -1, _id: 1 },
  experience: { experienceYears: -1, createdAt: -1, _id: 1 },
  newest: { createdAt: -1, _id: 1 },
};

interface ProviderLookupMaps {
  departments: Map<string, DepartmentSummaryDTO>;
  clinics: Map<string, ProviderDocument>;
}

function slugifyName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "provider";
}

function normalizeOptionalText(value: string | undefined): string | null {
  if (value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeQualifications(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter((value) => value.length > 0),
    ),
  );
}

async function buildLookupMaps(docs: ProviderDocument[]): Promise<ProviderLookupMaps> {
  const departmentIds = new Set<string>();
  const clinicIds = new Set<string>();

  for (const doc of docs) {
    for (const id of doc.departmentIds) {
      departmentIds.add(id.toHexString());
    }
    if (doc.clinicId) {
      clinicIds.add(doc.clinicId.toHexString());
    }
  }

  const [departments, clinics] = await Promise.all([
    findDepartmentsByIds(
      Array.from(departmentIds).map((id) => new ObjectId(id)),
    ),
    clinicIds.size > 0
      ? providersCollection()
          .find({ _id: { $in: Array.from(clinicIds).map((id) => new ObjectId(id)) } })
          .toArray()
      : Promise.resolve([] as ProviderDocument[]),
  ]);

  const departmentMap = new Map<string, DepartmentSummaryDTO>();
  for (const department of departments as DepartmentDocument[]) {
    departmentMap.set(department._id.toHexString(), {
      id: department._id.toHexString(),
      name: department.name,
      slug: department.slug,
      icon: department.icon,
    });
  }

  const clinicMap = new Map<string, ProviderDocument>();
  for (const clinic of clinics) {
    clinicMap.set(clinic._id.toHexString(), clinic);
  }

  return { departments: departmentMap, clinics: clinicMap };
}

function toClinicSummary(
  clinic: ProviderDocument | undefined,
  publicOnly: boolean,
): ClinicSummaryDTO | null {
  if (!clinic) return null;
  if (
    publicOnly &&
    (clinic.verificationStatus !== "approved" || !clinic.isActive)
  ) {
    return null;
  }
  return {
    id: clinic._id.toHexString(),
    name: clinic.name,
    slug: clinic.slug,
    image: clinic.image ?? null,
  };
}

function toPublicProviderDTO(
  doc: ProviderDocument,
  maps: ProviderLookupMaps,
  doctorCount?: number,
): PublicProviderDTO {
  const departments = doc.departmentIds
    .map((id) => maps.departments.get(id.toHexString()))
    .filter((department): department is DepartmentSummaryDTO => Boolean(department));

  const dto: PublicProviderDTO = {
    id: doc._id.toHexString(),
    providerType: doc.providerType,
    name: doc.name,
    slug: doc.slug,
    image: doc.image ?? null,
    bio: doc.bio,
    departments,
    qualifications: doc.qualifications,
    experienceYears: doc.experienceYears,
    consultationFee: doc.consultationFee,
    location: doc.location,
    address: doc.address ?? null,
    consultationModes: doc.consultationModes,
    clinic: toClinicSummary(
      doc.clinicId ? maps.clinics.get(doc.clinicId.toHexString()) : undefined,
      true,
    ),
    ratingAverage:
      typeof doc.ratingAverage === "number" && Number.isFinite(doc.ratingAverage)
        ? Math.round(doc.ratingAverage * 100) / 100
        : 0,
    ratingCount:
      typeof doc.ratingCount === "number" && Number.isFinite(doc.ratingCount)
        ? doc.ratingCount
        : 0,
    verified: doc.verificationStatus === "approved" && doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };

  if (doctorCount !== undefined) {
    dto.doctorCount = doctorCount;
  }

  return dto;
}

function toProviderProfileDTO(
  doc: ProviderDocument,
  maps: ProviderLookupMaps,
): ProviderProfileDTO {
  const base = toPublicProviderDTO(doc, maps);
  return {
    ...base,
    clinic: toClinicSummary(
      doc.clinicId ? maps.clinics.get(doc.clinicId.toHexString()) : undefined,
      false,
    ),
    licenseNumber: doc.licenseNumber,
    documentUrls: doc.documentUrls,
    verificationStatus: doc.verificationStatus,
    rejectionReason: doc.rejectionReason ?? null,
    isActive: doc.isActive,
    verifiedAt: doc.verifiedAt ? doc.verifiedAt.toISOString() : null,
    suspendedAt: doc.suspendedAt ? doc.suspendedAt.toISOString() : null,
    statusHistory: (doc.statusHistory ?? []).map((event) => ({
      status: event.status,
      changedAt: event.changedAt.toISOString(),
      note: event.note ?? null,
    })),
  };
}

async function mapPublicProviders(
  docs: ProviderDocument[],
  providerType: ProviderType,
): Promise<PublicProviderDTO[]> {
  const maps = await buildLookupMaps(docs);
  const doctorCounts =
    providerType === "clinic" ? await countDoctorsByClinic(docs.map((doc) => doc._id)) : null;

  return docs.map((doc) =>
    toPublicProviderDTO(
      doc,
      maps,
      doctorCounts ? (doctorCounts.get(doc._id.toHexString()) ?? 0) : undefined,
    ),
  );
}

async function countDoctorsByClinic(clinicIds: ObjectId[]): Promise<Map<string, number>> {
  if (clinicIds.length === 0) return new Map();
  const rows = await providersCollection()
    .aggregate<{ _id: ObjectId; count: number }>([
      {
        $match: {
          providerType: "doctor",
          verificationStatus: "approved",
          isActive: true,
          clinicId: { $in: clinicIds },
        },
      },
      { $group: { _id: "$clinicId", count: { $sum: 1 } } },
    ])
    .toArray();

  const map = new Map<string, number>();
  for (const row of rows) {
    if (row._id) map.set(row._id.toHexString(), row.count);
  }
  return map;
}

async function validateClinicAffiliation(
  clinicId: string,
  ownProviderId?: ObjectId,
): Promise<ObjectId> {
  const objectId = toObjectId(clinicId, "Selected clinic was not found.");
  if (ownProviderId && objectId.equals(ownProviderId)) {
    throw new ApiError(400, "A provider cannot be affiliated with itself.");
  }

  const clinic = await providersCollection().findOne({
    _id: objectId,
    providerType: "clinic",
  });
  if (!clinic) {
    throw new ApiError(400, "Selected clinic was not found.");
  }
  if (clinic.verificationStatus !== "approved" || !clinic.isActive) {
    throw new ApiError(400, "Selected clinic is not an approved, active clinic.");
  }
  return objectId;
}

async function findOwnProviderDocument(ownerId: ObjectId): Promise<ProviderDocument> {
  const doc = await providersCollection().findOne({ ownerId });
  if (!doc) {
    throw new ApiError(404, "You have not created a provider profile yet.");
  }
  return doc;
}

export async function getOwnProviderProfile(
  ownerId: ObjectId,
): Promise<ProviderProfileDTO | null> {
  const doc = await providersCollection().findOne({ ownerId });
  if (!doc) return null;
  const maps = await buildLookupMaps([doc]);
  return toProviderProfileDTO(doc, maps);
}

export async function createOwnProviderProfile(
  ownerId: ObjectId,
  input: CreateProviderInput,
): Promise<ProviderProfileDTO> {
  const existing = await providersCollection().findOne({ ownerId });
  if (existing) {
    throw new ApiError(409, "You already have a provider profile. Update it instead.");
  }

  const departmentIds = await assertActiveDepartmentIds(input.departmentIds);
  const now = new Date();
  const id = new ObjectId();

  let clinicId: ObjectId | null = null;
  if (input.providerType === "doctor" && input.clinicId) {
    clinicId = await validateClinicAffiliation(input.clinicId);
  }

  const doc: ProviderDocument = {
    _id: id,
    ownerId,
    providerType: input.providerType,
    name: input.name,
    slug: `${slugifyName(input.name)}-${id.toHexString().slice(-6)}`,
    image: normalizeOptionalText(input.image),
    bio: input.bio,
    departmentIds,
    qualifications: normalizeQualifications(input.qualifications),
    licenseNumber: input.licenseNumber,
    experienceYears: input.experienceYears,
    consultationFee: input.consultationFee,
    location: input.location,
    address: normalizeOptionalText(input.address),
    consultationModes: input.consultationModes,
    clinicId,
    documentUrls: input.documentUrls ?? [],
    verificationStatus: "pending",
    rejectionReason: null,
    isActive: false,
    verifiedAt: null,
    verifiedBy: null,
    suspendedAt: null,
    statusHistory: [
      {
        status: "pending",
        changedAt: now,
        note: "Provider profile submitted for admin verification",
      },
    ],
    ratingAverage: 0,
    ratingCount: 0,
    ratingRevision: 0,
    ratingUpdatedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  await providersCollection().insertOne(doc);
  const maps = await buildLookupMaps([doc]);
  return toProviderProfileDTO(doc, maps);
}

export async function updateOwnProviderProfile(
  ownerId: ObjectId,
  input: UpdateProviderInput,
): Promise<ProviderProfileDTO> {
  const existing = await findOwnProviderDocument(ownerId);
  const updates: Partial<ProviderDocument> = { updatedAt: new Date() };

  if (input.name !== undefined) updates.name = input.name;
  if (input.image !== undefined) updates.image = normalizeOptionalText(input.image);
  if (input.bio !== undefined) updates.bio = input.bio;
  if (input.licenseNumber !== undefined) updates.licenseNumber = input.licenseNumber;
  if (input.experienceYears !== undefined) updates.experienceYears = input.experienceYears;
  if (input.consultationFee !== undefined) {
    updates.consultationFee = input.consultationFee;
  }
  if (input.location !== undefined) updates.location = input.location;
  if (input.address !== undefined) updates.address = normalizeOptionalText(input.address);
  if (input.consultationModes !== undefined) {
    updates.consultationModes = input.consultationModes;
  }
  if (input.documentUrls !== undefined) updates.documentUrls = input.documentUrls;

  if (input.departmentIds !== undefined) {
    updates.departmentIds = await assertActiveDepartmentIds(input.departmentIds);
  }

  if (input.qualifications !== undefined) {
    const qualifications = normalizeQualifications(input.qualifications);
    if (existing.providerType === "doctor" && qualifications.length === 0) {
      throw new ApiError(400, "A doctor profile must include at least one qualification.");
    }
    updates.qualifications = qualifications;
  }

  if (input.clinicId !== undefined) {
    if (existing.providerType !== "doctor") {
      throw new ApiError(400, "Only doctor profiles can be affiliated with a clinic.");
    }
    updates.clinicId = input.clinicId
      ? await validateClinicAffiliation(input.clinicId, existing._id)
      : null;
  }

  const now = new Date();
  const history = [...(existing.statusHistory ?? [])];
  const verificationFieldsChanged = (
    [
      "name",
      "licenseNumber",
      "departmentIds",
      "qualifications",
      "documentUrls",
    ] as const
  ).some((field) => {
    if (updates[field] === undefined) return false;
    return JSON.stringify(updates[field]) !== JSON.stringify(existing[field]);
  });

  if (existing.verificationStatus === "approved" && verificationFieldsChanged) {
    updates.verificationStatus = "pending";
    updates.isActive = false;
    updates.verifiedAt = null;
    updates.verifiedBy = null;
    history.push({
      status: "pending",
      changedAt: now,
      note: "Verification details updated; re-review required",
    });
  } else if (existing.verificationStatus === "rejected") {
    updates.verificationStatus = "pending";
    updates.rejectionReason = null;
    updates.isActive = false;
    history.push({
      status: "pending",
      changedAt: now,
      note: "Profile resubmitted after rejection",
    });
  }

  if (
    updates.verificationStatus !== undefined ||
    history.length !== (existing.statusHistory ?? []).length
  ) {
    updates.statusHistory = history;
  }

  const updated = await providersCollection().findOneAndUpdate(
    { _id: existing._id, ownerId },
    { $set: updates },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(404, "Provider profile not found.");
  }

  const maps = await buildLookupMaps([updated]);
  return toProviderProfileDTO(updated, maps);
}

export async function submitOwnProviderProfile(
  ownerId: ObjectId,
): Promise<ProviderProfileDTO> {
  const existing = await findOwnProviderDocument(ownerId);

  if (existing.verificationStatus === "approved") {
    throw new ApiError(400, "Your provider profile is already approved.");
  }
  if (existing.verificationStatus === "suspended") {
    throw new ApiError(
      400,
      "Your provider profile is suspended. Contact a CareSync administrator for reactivation.",
    );
  }
  if (!existing.image) {
    throw new ApiError(400, "Add a profile image before submitting your profile.");
  }
  if (existing.verificationStatus === "pending") {
    const maps = await buildLookupMaps([existing]);
    return toProviderProfileDTO(existing, maps);
  }

  const now = new Date();
  const updated = await providersCollection().findOneAndUpdate(
    { _id: existing._id, ownerId },
    {
      $set: {
        verificationStatus: "pending",
        rejectionReason: null,
        isActive: false,
        updatedAt: now,
        statusHistory: [
          ...(existing.statusHistory ?? []),
          {
            status: "pending",
            changedAt: now,
            note: "Profile resubmitted for verification",
          },
        ],
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(404, "Provider profile not found.");
  }
  const maps = await buildLookupMaps([updated]);
  return toProviderProfileDTO(updated, maps);
}

export async function listPublicProviders(
  providerType: ProviderType,
  query: PublicProviderListQuery,
): Promise<{ items: PublicProviderDTO[]; pagination: PaginationMeta }> {
  const filter: Filter<ProviderDocument> = { ...PUBLIC_FILTER, providerType };

  if (query.department) {
    const department = await findActiveDepartmentBySlug(query.department);
    if (!department) {
      return {
        items: [],
        pagination: buildPaginationMeta(0, query.page, query.pageSize),
      };
    }
    filter.departmentIds = department._id;
  }

  if (query.location) {
    filter.location = {
      $regex: `^${escapeRegex(query.location.trim())}$`,
      $options: "i",
    };
  }

  if (query.minFee !== undefined || query.maxFee !== undefined) {
    const feeFilter: { $gte?: number; $lte?: number } = {};
    if (query.minFee !== undefined) feeFilter.$gte = query.minFee;
    if (query.maxFee !== undefined) feeFilter.$lte = query.maxFee;
    filter.consultationFee = feeFilter;
  }

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), "i");
    filter.$or = [
      { name: pattern },
      { bio: pattern },
      { qualifications: pattern },
      { location: pattern },
    ];
  }

  const sort = SORT_MAP[query.sort];
  const skip = (query.page - 1) * query.pageSize;

  const [total, docs] = await Promise.all([
    providersCollection().countDocuments(filter),
    providersCollection()
      .find(filter)
      .sort(sort)
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  const items = await mapPublicProviders(docs, providerType);
  return {
    items,
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getPublicProvider(
  idOrSlug: string,
  providerType: ProviderType,
): Promise<PublicProviderDTO> {
  const filter: Filter<ProviderDocument> = { ...PUBLIC_FILTER, providerType };
  const identifier = idOrSlug.trim();

  if (/^[a-fA-F0-9]{24}$/.test(identifier)) {
    filter._id = new ObjectId(identifier);
  } else {
    filter.slug = identifier.toLowerCase();
  }

  const doc = await providersCollection().findOne(filter);
  if (!doc) {
    throw new ApiError(
      404,
      providerType === "doctor" ? "Doctor not found." : "Clinic not found.",
    );
  }

  const [dto] = await mapPublicProviders([doc], providerType);
  if (!dto) {
    throw new ApiError(404, "Provider not found.");
  }
  return dto;
}

export async function listPublicDoctorsByClinic(
  clinicId: ObjectId,
  limit = 12,
): Promise<PublicProviderDTO[]> {
  const docs = await providersCollection()
    .find({
      ...PUBLIC_FILTER,
      providerType: "doctor",
      clinicId,
    })
    .sort({ experienceYears: -1, createdAt: -1 })
    .limit(limit)
    .toArray();
  return mapPublicProviders(docs, "doctor");
}

export async function listFeaturedSpecialists(limit = 6): Promise<PublicProviderDTO[]> {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 12);
  const docs = await providersCollection()
    .find({ ...PUBLIC_FILTER, providerType: "doctor" })
    .sort({ experienceYears: -1, createdAt: -1 })
    .limit(safeLimit)
    .toArray();
  return mapPublicProviders(docs, "doctor");
}

export async function listPublicDoctorsByDepartmentIds(
  departmentIds: ObjectId[],
  limit = 6,
): Promise<PublicProviderDTO[]> {
  if (departmentIds.length === 0) return [];
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 12);
  const docs = await providersCollection()
    .find({
      ...PUBLIC_FILTER,
      providerType: "doctor",
      departmentIds: { $in: departmentIds },
    })
    .sort({
      ratingAverage: -1,
      ratingCount: -1,
      experienceYears: -1,
      createdAt: -1,
      _id: 1,
    })
    .limit(safeLimit)
    .toArray();
  return mapPublicProviders(docs, "doctor");
}

export async function listPublicLocations(): Promise<string[]> {
  const locations = await providersCollection().distinct("location", PUBLIC_FILTER);
  return locations
    .filter((location): location is string => typeof location === "string" && location.length > 0)
    .sort((a, b) => a.localeCompare(b));
}

async function getOwnerMap(ownerIds: ObjectId[]): Promise<Map<string, ProviderOwnerDTO>> {
  if (ownerIds.length === 0) return new Map();
  const users = await usersCollection()
    .find({ _id: { $in: ownerIds } })
    .toArray();

  const map = new Map<string, ProviderOwnerDTO>();
  for (const user of users as UserDocument[]) {
    const id = typeof user._id === "string" ? user._id : user._id.toHexString();
    map.set(id, {
      id,
      name: user.name,
      email: user.email,
      image: user.image ?? null,
      approvalStatus: user.approvalStatus ?? "approved",
    });
  }
  return map;
}

async function mapAdminProviders(docs: ProviderDocument[]): Promise<AdminProviderDTO[]> {
  const maps = await buildLookupMaps(docs);
  const owners = await getOwnerMap(docs.map((doc) => doc.ownerId));
  return docs.map((doc) => ({
    ...toProviderProfileDTO(doc, maps),
    owner: owners.get(doc.ownerId.toHexString()) ?? null,
  }));
}

export async function listAdminProviders(query: AdminProviderListQuery): Promise<{
  providers: AdminProviderDTO[];
  pagination: PaginationMeta;
}> {
  const filter: Filter<ProviderDocument> = {};
  if (query.status !== "all") {
    filter.verificationStatus = query.status;
  }
  if (query.type !== "all") {
    filter.providerType = query.type;
  }
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), "i");
    filter.$or = [
      { name: pattern },
      { licenseNumber: pattern },
      { location: pattern },
    ];
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    providersCollection().countDocuments(filter),
    providersCollection()
      .find(filter)
      .sort({ updatedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  return {
    providers: await mapAdminProviders(docs),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getAdminProvider(id: string): Promise<AdminProviderDTO> {
  const doc = await providersCollection().findOne({
    _id: toObjectId(id, "Provider profile not found."),
  });
  if (!doc) {
    throw new ApiError(404, "Provider profile not found.");
  }
  const [dto] = await mapAdminProviders([doc]);
  if (!dto) {
    throw new ApiError(404, "Provider profile not found.");
  }
  return dto;
}

function assertTransition(
  current: VerificationStatus,
  action: ProviderReviewAction,
): void {
  const allowed: Record<ProviderReviewAction, VerificationStatus[]> = {
    approve: ["pending", "rejected"],
    reject: ["pending"],
    suspend: ["approved"],
    reactivate: ["suspended"],
  };

  if (!allowed[action].includes(current)) {
    const messages: Record<ProviderReviewAction, string> = {
      approve:
        current === "approved"
          ? "This provider is already approved."
          : "Suspended providers must be reactivated instead of approved.",
      reject:
        current === "approved"
          ? "Approved providers must be suspended instead of rejected."
          : "Only pending applications can be rejected.",
      suspend:
        current === "suspended"
          ? "This provider is already suspended."
          : "Only approved providers can be suspended.",
      reactivate: "Only suspended providers can be reactivated.",
    };
    throw new ApiError(400, messages[action]);
  }
}

export async function reviewProvider(
  providerId: string,
  action: ProviderReviewAction,
  adminId: string,
  options: { reason?: string; note?: string } = {},
): Promise<AdminProviderDTO> {
  const objectId = toObjectId(providerId, "Provider profile not found.");
  const existing = await providersCollection().findOne({ _id: objectId });
  if (!existing) {
    throw new ApiError(404, "Provider profile not found.");
  }

  assertTransition(existing.verificationStatus, action);

  const adminObjectId = toObjectId(adminId, "Administrator account not found.");
  const now = new Date();
  const updates: Partial<ProviderDocument> = { updatedAt: now };
  const history = [...(existing.statusHistory ?? [])];
  let nextStatus: VerificationStatus;
  let note: string | undefined = options.note?.trim() || undefined;

  if (action === "approve") {
    nextStatus = "approved";
    updates.verificationStatus = "approved";
    updates.isActive = true;
    updates.verifiedAt = now;
    updates.verifiedBy = adminObjectId;
    updates.rejectionReason = null;
    updates.suspendedAt = null;
    note ??= "Provider profile approved";
  } else if (action === "reject") {
    const reason = options.reason?.trim();
    if (!reason) {
      throw new ApiError(400, "A rejection reason is required.");
    }
    nextStatus = "rejected";
    updates.verificationStatus = "rejected";
    updates.isActive = false;
    updates.verifiedAt = null;
    updates.verifiedBy = null;
    updates.rejectionReason = reason;
    note = reason;
  } else if (action === "suspend") {
    nextStatus = "suspended";
    updates.verificationStatus = "suspended";
    updates.isActive = false;
    updates.suspendedAt = now;
    note ??= "Provider listing suspended";
  } else {
    nextStatus = "approved";
    updates.verificationStatus = "approved";
    updates.isActive = true;
    updates.suspendedAt = null;
    updates.rejectionReason = null;
    updates.verifiedAt = existing.verifiedAt ?? now;
    updates.verifiedBy = adminObjectId;
    note ??= "Provider listing reactivated";
  }

  history.push({
    status: nextStatus,
    changedAt: now,
    changedBy: adminObjectId,
    ...(note ? { note } : {}),
  });
  updates.statusHistory = history;

  const updated = await providersCollection().findOneAndUpdate(
    { _id: objectId },
    { $set: updates },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(404, "Provider profile not found.");
  }

  // Keep the operator account approval state in sync with provider verification
  // decisions that grant or revoke trust. Suspension only hides the public listing.
  if (action === "approve" || action === "reactivate") {
    await updateUserById(updated.ownerId.toHexString(), { approvalStatus: "approved" });
  } else if (action === "reject") {
    await updateUserById(updated.ownerId.toHexString(), { approvalStatus: "rejected" });
  }

  const [dto] = await mapAdminProviders([updated]);
  if (!dto) {
    throw new ApiError(404, "Provider profile not found.");
  }
  return dto;
}

/**
 * Called by the existing admin operator approval workflow so approving or
 * rejecting an operator account also updates their provider listing.
 */
export async function syncProviderWithOperatorStatus(
  ownerId: ObjectId,
  status: "approved" | "rejected",
  adminId?: string,
): Promise<void> {
  const existing = await providersCollection().findOne({ ownerId });
  if (!existing) return;

  const now = new Date();
  const history = [...(existing.statusHistory ?? [])];
  const updates: Partial<ProviderDocument> = {
    updatedAt: now,
    verificationStatus: status,
    isActive: status === "approved",
  };

  if (status === "approved") {
    updates.verifiedAt = now;
    updates.verifiedBy = toObjectIdOrNull(adminId);
    updates.rejectionReason = null;
    updates.suspendedAt = null;
  } else {
    updates.verifiedAt = null;
    updates.verifiedBy = null;
    updates.rejectionReason = "Operator account application was rejected.";
  }

  history.push({
    status,
    changedAt: now,
    ...(adminId ? { changedBy: toObjectIdOrNull(adminId) ?? undefined } : {}),
    note:
      status === "approved"
        ? "Synced from operator account approval"
        : "Synced from operator account rejection",
  });
  updates.statusHistory = history;

  await providersCollection().updateOne({ _id: existing._id }, { $set: updates });
}
