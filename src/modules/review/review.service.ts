import { ObjectId, type Filter } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import {
  buildPaginationMeta,
  escapeRegex,
  type PaginationMeta,
} from "../../utils/pagination.js";
import { appointmentsCollection } from "../appointment/appointment.model.js";
import { providersCollection } from "../provider/provider.model.js";
import type { ProviderDocument } from "../provider/provider.interface.js";
import { usersCollection } from "../user/user.service.js";
import type { UserDocument } from "../user/user.interface.js";
import { reviewsCollection } from "./review.model.js";
import type {
  AdminReviewDTO,
  AdminReviewPatientDTO,
  DoctorRatingSummaryDTO,
  PatientReviewDTO,
  PublicReviewDTO,
  ReviewDocument,
} from "./review.interface.js";
import type {
  AdminReviewListQuery,
  AdminReviewVisibilityInput,
  CreateReviewInput,
  DoctorReviewsQuery,
  PatientReviewListQuery,
  UpdateReviewInput,
} from "./review.validation.js";

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function normalizeComment(comment: string | undefined): string | null {
  if (comment === undefined) return null;
  const trimmed = comment.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toPublicReviewDTO(
  doc: ReviewDocument,
  reviewerName: string,
): PublicReviewDTO {
  return {
    id: doc._id.toHexString(),
    doctorId: doc.doctorId.toHexString(),
    rating: doc.rating,
    comment: doc.comment ?? null,
    reviewerName,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    editedAt: doc.editedAt ? doc.editedAt.toISOString() : null,
  };
}

function toPatientReviewDTO(doc: ReviewDocument): PatientReviewDTO {
  return {
    id: doc._id.toHexString(),
    appointmentId: doc.appointmentId.toHexString(),
    appointmentCode: doc.appointmentCode,
    doctorId: doc.doctorId.toHexString(),
    doctorName: doc.doctorName,
    clinicId: doc.clinicId ? doc.clinicId.toHexString() : null,
    rating: doc.rating,
    comment: doc.comment ?? null,
    isVisible: doc.isVisible,
    moderationReason: doc.isVisible ? null : doc.moderationReason ?? null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    editedAt: doc.editedAt ? doc.editedAt.toISOString() : null,
  };
}

function toAdminReviewPatient(user: UserDocument): AdminReviewPatientDTO {
  const id = typeof user._id === "string" ? user._id : user._id.toHexString();
  return { id, name: user.name, email: user.email };
}

function toAdminReviewDTO(
  doc: ReviewDocument,
  patient: AdminReviewPatientDTO | null,
): AdminReviewDTO {
  return {
    ...toPatientReviewDTO(doc),
    patientId: doc.patientId.toHexString(),
    patient,
    moderatedBy: doc.moderatedBy ? doc.moderatedBy.toHexString() : null,
    moderatedAt: doc.moderatedAt ? doc.moderatedAt.toISOString() : null,
  };
}

function anonymizeReviewerName(fullName: string | undefined | null): string {
  const parts = (fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Verified patient";
  const first = parts[0] ?? "Verified";
  if (parts.length === 1) return first;
  const last = parts[parts.length - 1] ?? "";
  return `${first} ${last.charAt(0).toUpperCase()}.`;
}

async function bumpProviderRatingRevision(providerId: ObjectId): Promise<void> {
  await providersCollection().updateOne(
    { _id: providerId },
    { $inc: { ratingRevision: 1 } },
  );
}

async function computeRatingSummary(
  doctorId: ObjectId,
): Promise<DoctorRatingSummaryDTO> {
  const rows = await reviewsCollection()
    .aggregate<{ count: number; average: number }>([
      { $match: { doctorId, isVisible: true } },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          average: { $avg: "$rating" },
        },
      },
    ])
    .toArray();
  const count = rows[0]?.count ?? 0;
  const average = count > 0 ? rows[0]?.average ?? 0 : 0;
  return {
    averageRating: count > 0 ? Math.round(average * 100) / 100 : 0,
    totalReviews: count,
  };
}

/**
 * Recomputes the doctor's public rating summary from visible reviews. A
 * per-provider revision guard prevents a slower concurrent recompute from
 * overwriting a newer summary.
 */
async function recomputeProviderRating(providerId: ObjectId): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const provider = await providersCollection().findOne(
      { _id: providerId },
      { projection: { ratingRevision: 1 } },
    );
    if (!provider) return;
    const revision =
      typeof provider.ratingRevision === "number" ? provider.ratingRevision : 0;
    const summary = await computeRatingSummary(providerId);
    const filter: Filter<ProviderDocument> =
      revision === 0
        ? {
            _id: providerId,
            $or: [
              { ratingRevision: 0 },
              { ratingRevision: { $exists: false } },
            ],
          }
        : { _id: providerId, ratingRevision: revision };

    const result = await providersCollection().updateOne(filter, {
      $set: {
        ratingAverage: summary.averageRating,
        ratingCount: summary.totalReviews,
        ratingUpdatedAt: new Date(),
      },
    });
    if (result.matchedCount === 1) return;
  }

  // Best-effort fallback if repeated concurrent mutations kept moving the
  // revision; the latest mutation also schedules its own recompute.
  const summary = await computeRatingSummary(providerId);
  await providersCollection().updateOne(
    { _id: providerId },
    {
      $set: {
        ratingAverage: summary.averageRating,
        ratingCount: summary.totalReviews,
        ratingUpdatedAt: new Date(),
      },
    },
  );
}

async function refreshProviderRating(providerId: ObjectId): Promise<void> {
  await bumpProviderRatingRevision(providerId);
  await recomputeProviderRating(providerId);
}

export async function createReview(
  patientId: ObjectId,
  input: CreateReviewInput,
): Promise<PatientReviewDTO> {
  const appointmentId = toObjectId(input.appointmentId, "Appointment not found.");
  const appointment = await appointmentsCollection().findOne({
    _id: appointmentId,
    patientId,
  });
  if (!appointment) {
    throw new ApiError(404, "Appointment not found.");
  }
  if (appointment.status !== "completed") {
    throw new ApiError(
      409,
      "Reviews can only be submitted for completed appointments.",
    );
  }
  if (appointment.providerType !== "doctor") {
    throw new ApiError(409, "Reviews are only available for doctor appointments.");
  }

  const existing = await reviewsCollection().findOne({
    appointmentId: appointment._id,
  });
  if (existing) {
    throw new ApiError(409, "A review has already been submitted for this appointment.");
  }

  const now = new Date();
  const doc: ReviewDocument = {
    _id: new ObjectId(),
    appointmentId: appointment._id,
    appointmentCode: appointment.code,
    doctorId: appointment.providerId,
    doctorName: appointment.providerName,
    clinicId: appointment.clinicId ?? null,
    patientId,
    rating: input.rating,
    comment: normalizeComment(input.comment),
    isVisible: true,
    moderatedBy: null,
    moderatedAt: null,
    moderationReason: null,
    createdAt: now,
    updatedAt: now,
    editedAt: null,
  };

  try {
    await reviewsCollection().insertOne(doc);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, "A review has already been submitted for this appointment.");
    }
    throw error;
  }

  await refreshProviderRating(doc.doctorId);
  return toPatientReviewDTO(doc);
}

export async function updatePatientReview(
  patientId: ObjectId,
  reviewIdInput: string,
  input: UpdateReviewInput,
): Promise<PatientReviewDTO> {
  const reviewId = toObjectId(reviewIdInput, "Review not found.");
  const existing = await reviewsCollection().findOne({
    _id: reviewId,
    patientId,
  });
  if (!existing) {
    throw new ApiError(404, "Review not found.");
  }

  const now = new Date();
  const updates: Partial<ReviewDocument> = {
    updatedAt: now,
    editedAt: now,
  };
  if (input.rating !== undefined) updates.rating = input.rating;
  if (input.comment !== undefined) updates.comment = normalizeComment(input.comment);

  const updated = await reviewsCollection().findOneAndUpdate(
    { _id: reviewId, patientId },
    { $set: updates },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(404, "Review not found.");
  }

  await refreshProviderRating(updated.doctorId);
  return toPatientReviewDTO(updated);
}

export async function listPatientReviews(
  patientId: ObjectId,
  query: PatientReviewListQuery,
): Promise<{ reviews: PatientReviewDTO[]; pagination: PaginationMeta }> {
  const filter: Filter<ReviewDocument> = { patientId };
  if (query.appointmentId) {
    filter.appointmentId = new ObjectId(query.appointmentId);
  }
  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    reviewsCollection().countDocuments(filter),
    reviewsCollection()
      .find(filter)
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);
  return {
    reviews: docs.map(toPatientReviewDTO),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function listPublicDoctorReviews(
  doctorIdOrSlug: string,
  query: DoctorReviewsQuery,
): Promise<{
  doctorId: string;
  reviews: PublicReviewDTO[];
  summary: DoctorRatingSummaryDTO;
  pagination: PaginationMeta;
}> {
  const filter: Filter<ProviderDocument> = {
    providerType: "doctor",
    verificationStatus: "approved",
    isActive: true,
  };
  const identifier = doctorIdOrSlug.trim();
  if (/^[a-fA-F0-9]{24}$/.test(identifier)) {
    filter._id = new ObjectId(identifier);
  } else {
    filter.slug = identifier.toLowerCase();
  }

  const doctor = await providersCollection().findOne(filter, {
    projection: { _id: 1 },
  });
  if (!doctor) {
    throw new ApiError(404, "Doctor not found.");
  }

  const reviewFilter: Filter<ReviewDocument> = {
    doctorId: doctor._id,
    isVisible: true,
  };
  const skip = (query.page - 1) * query.pageSize;
  const [total, docs, summary] = await Promise.all([
    reviewsCollection().countDocuments(reviewFilter),
    reviewsCollection()
      .find(reviewFilter)
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
    computeRatingSummary(doctor._id),
  ]);

  const patientIds = Array.from(
    new Map(docs.map((doc) => [doc.patientId.toHexString(), doc.patientId])).values(),
  );
  const patients =
    patientIds.length > 0
      ? await usersCollection().find({ _id: { $in: patientIds } }).toArray()
      : [];
  const patientNameMap = new Map<string, string>();
  for (const patient of patients) {
    const id = typeof patient._id === "string" ? patient._id : patient._id.toHexString();
    patientNameMap.set(id, patient.name);
  }

  return {
    doctorId: doctor._id.toHexString(),
    reviews: docs.map((doc) =>
      toPublicReviewDTO(
        doc,
        anonymizeReviewerName(patientNameMap.get(doc.patientId.toHexString())),
      ),
    ),
    summary,
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

async function resolvePatientIdsByPattern(pattern: RegExp): Promise<ObjectId[]> {
  const users = await usersCollection()
    .find(
      { $or: [{ name: pattern }, { email: pattern }] },
      { projection: { _id: 1 } },
    )
    .toArray();
  const ids: ObjectId[] = [];
  for (const user of users) {
    if (typeof user._id === "string") {
      if (/^[a-fA-F0-9]{24}$/.test(user._id)) ids.push(new ObjectId(user._id));
    } else {
      ids.push(user._id);
    }
  }
  return ids;
}

async function mapAdminReviews(docs: ReviewDocument[]): Promise<AdminReviewDTO[]> {
  const patientIds = Array.from(
    new Map(docs.map((doc) => [doc.patientId.toHexString(), doc.patientId])).values(),
  );
  const patients =
    patientIds.length > 0
      ? await usersCollection().find({ _id: { $in: patientIds } }).toArray()
      : [];
  const patientMap = new Map<string, AdminReviewPatientDTO>();
  for (const patient of patients) {
    const dto = toAdminReviewPatient(patient);
    patientMap.set(dto.id, dto);
  }
  return docs.map((doc) =>
    toAdminReviewDTO(doc, patientMap.get(doc.patientId.toHexString()) ?? null),
  );
}

export async function listAdminReviews(query: AdminReviewListQuery): Promise<{
  reviews: AdminReviewDTO[];
  pagination: PaginationMeta;
}> {
  const filter: Filter<ReviewDocument> = {};
  if (query.visibility === "visible") filter.isVisible = true;
  if (query.visibility === "hidden") filter.isVisible = false;

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), "i");
    const patientIds = await resolvePatientIdsByPattern(pattern);
    filter.$or = [
      { doctorName: pattern },
      { appointmentCode: pattern },
      { comment: pattern },
      ...(patientIds.length > 0 ? [{ patientId: { $in: patientIds } }] : []),
    ];
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    reviewsCollection().countDocuments(filter),
    reviewsCollection()
      .find(filter)
      .sort({ createdAt: -1, _id: 1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  return {
    reviews: await mapAdminReviews(docs),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getAdminReview(reviewIdInput: string): Promise<AdminReviewDTO> {
  const reviewId = toObjectId(reviewIdInput, "Review not found.");
  const doc = await reviewsCollection().findOne({ _id: reviewId });
  if (!doc) {
    throw new ApiError(404, "Review not found.");
  }
  const [dto] = await mapAdminReviews([doc]);
  if (!dto) {
    throw new ApiError(404, "Review not found.");
  }
  return dto;
}

export async function setReviewVisibility(
  adminId: ObjectId,
  reviewIdInput: string,
  input: AdminReviewVisibilityInput,
): Promise<AdminReviewDTO> {
  const reviewId = toObjectId(reviewIdInput, "Review not found.");
  const existing = await reviewsCollection().findOne({ _id: reviewId });
  if (!existing) {
    throw new ApiError(404, "Review not found.");
  }

  const now = new Date();
  const updated = await reviewsCollection().findOneAndUpdate(
    { _id: reviewId },
    {
      $set: {
        isVisible: input.isVisible,
        moderatedBy: adminId,
        moderatedAt: now,
        moderationReason: input.reason?.trim() ? input.reason.trim() : null,
        updatedAt: now,
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(404, "Review not found.");
  }

  await refreshProviderRating(updated.doctorId);
  const [dto] = await mapAdminReviews([updated]);
  if (!dto) {
    throw new ApiError(404, "Review not found.");
  }
  return dto;
}
