import { ObjectId, type Filter } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import { providersCollection } from "../provider/provider.model.js";
import { departmentsCollection } from "./department.model.js";
import type {
  DepartmentDocument,
  DepartmentDTO,
  DepartmentWithCountsDTO,
} from "./department.interface.js";
import type {
  CreateDepartmentInput,
  UpdateDepartmentInput,
} from "./department.validation.js";

function slugifyName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "department";
}

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function toDepartmentDTO(doc: DepartmentDocument): DepartmentDTO {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description,
    icon: doc.icon,
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

async function assertUniqueDepartment(
  name: string,
  slug: string,
  excludeId?: ObjectId,
): Promise<void> {
  const filter: Filter<DepartmentDocument> = {
    $or: [{ slug }, { nameKey: normalizeNameKey(name) }],
  };
  if (excludeId) {
    filter._id = { $ne: excludeId };
  }

  const duplicate = await departmentsCollection().findOne(filter);
  if (!duplicate) return;

  if (duplicate.slug === slug) {
    throw new ApiError(409, "A department with this slug already exists.");
  }
  throw new ApiError(409, "A department with this name already exists.");
}

export async function listDepartments(includeInactive = true): Promise<DepartmentDTO[]> {
  const filter: Filter<DepartmentDocument> = includeInactive ? {} : { isActive: true };
  const docs = await departmentsCollection()
    .find(filter)
    .sort({ name: 1 })
    .toArray();
  return docs.map(toDepartmentDTO);
}

export async function listActiveDepartmentsWithCounts(): Promise<DepartmentWithCountsDTO[]> {
  const docs = await departmentsCollection()
    .find({ isActive: true })
    .sort({ name: 1 })
    .toArray();

  if (docs.length === 0) return [];

  const ids = docs.map((doc) => doc._id);
  const counts = await providersCollection()
    .aggregate<{ _id: { departmentId: ObjectId; providerType: string }; count: number }>([
      {
        $match: {
          verificationStatus: "approved",
          isActive: true,
          departmentIds: { $in: ids },
        },
      },
      { $unwind: "$departmentIds" },
      { $match: { departmentIds: { $in: ids } } },
      {
        $group: {
          _id: { departmentId: "$departmentIds", providerType: "$providerType" },
          count: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const countMap = new Map<string, { doctorCount: number; clinicCount: number }>();
  for (const row of counts) {
    const key = row._id.departmentId.toHexString();
    const current = countMap.get(key) ?? { doctorCount: 0, clinicCount: 0 };
    if (row._id.providerType === "clinic") {
      current.clinicCount += row.count;
    } else {
      current.doctorCount += row.count;
    }
    countMap.set(key, current);
  }

  return docs.map((doc) => {
    const countsForDept = countMap.get(doc._id.toHexString()) ?? {
      doctorCount: 0,
      clinicCount: 0,
    };
    return {
      ...toDepartmentDTO(doc),
      ...countsForDept,
    };
  });
}

export async function getDepartmentById(id: string): Promise<DepartmentDocument> {
  const doc = await departmentsCollection().findOne({
    _id: toObjectId(id, "Department not found."),
  });
  if (!doc) {
    throw new ApiError(404, "Department not found.");
  }
  return doc;
}

export async function createDepartment(
  input: CreateDepartmentInput,
): Promise<DepartmentDTO> {
  const now = new Date();
  const slug = input.slug ?? slugifyName(input.name);
  await assertUniqueDepartment(input.name, slug);

  const doc: DepartmentDocument = {
    _id: new ObjectId(),
    name: input.name,
    nameKey: normalizeNameKey(input.name),
    slug,
    description: input.description,
    icon: input.icon,
    isActive: input.isActive,
    createdAt: now,
    updatedAt: now,
  };

  await departmentsCollection().insertOne(doc);
  return toDepartmentDTO(doc);
}

export async function updateDepartment(
  id: string,
  input: UpdateDepartmentInput,
): Promise<DepartmentDTO> {
  const objectId = toObjectId(id, "Department not found.");
  const existing = await departmentsCollection().findOne({ _id: objectId });
  if (!existing) {
    throw new ApiError(404, "Department not found.");
  }

  const nextName = input.name ?? existing.name;
  const nextSlug = input.slug ?? existing.slug;
  await assertUniqueDepartment(nextName, nextSlug, objectId);

  const updates: Partial<DepartmentDocument> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) {
    updates.name = input.name;
    updates.nameKey = normalizeNameKey(input.name);
  }
  if (input.slug !== undefined) updates.slug = input.slug;
  if (input.description !== undefined) updates.description = input.description;
  if (input.icon !== undefined) updates.icon = input.icon;
  if (input.isActive !== undefined) updates.isActive = input.isActive;

  const updated = await departmentsCollection().findOneAndUpdate(
    { _id: objectId },
    { $set: updates },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(404, "Department not found.");
  }
  return toDepartmentDTO(updated);
}

export async function deleteDepartment(id: string): Promise<void> {
  const objectId = toObjectId(id, "Department not found.");
  const existing = await departmentsCollection().findOne({ _id: objectId });
  if (!existing) {
    throw new ApiError(404, "Department not found.");
  }

  const referenceCount = await providersCollection().countDocuments({
    departmentIds: objectId,
  });
  if (referenceCount > 0) {
    throw new ApiError(
      409,
      `This department cannot be deleted because it is referenced by ${referenceCount} provider profile${referenceCount === 1 ? "" : "s"}. Deactivate it instead.`,
    );
  }

  await departmentsCollection().deleteOne({ _id: objectId });
}

export async function findActiveDepartmentBySlug(slug: string): Promise<DepartmentDocument | null> {
  return departmentsCollection().findOne({ slug: slug.trim().toLowerCase(), isActive: true });
}

export async function findDepartmentsByIds(ids: ObjectId[]): Promise<DepartmentDocument[]> {
  if (ids.length === 0) return [];
  return departmentsCollection().find({ _id: { $in: ids } }).toArray();
}

export async function assertActiveDepartmentIds(ids: string[]): Promise<ObjectId[]> {
  const uniqueIds = Array.from(new Set(ids));
  const objectIds = uniqueIds.map((id) => toObjectId(id, "Selected department was not found."));
  const found = await departmentsCollection()
    .find({ _id: { $in: objectIds }, isActive: true })
    .toArray();

  if (found.length !== objectIds.length) {
    throw new ApiError(400, "One or more selected departments do not exist or are inactive.");
  }

  // Preserve the client-supplied order so the first department is the primary specialty.
  return objectIds;
}
