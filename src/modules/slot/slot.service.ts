import { ObjectId, type Filter, type Sort } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import {
  addDaysToDateString,
  buildLocalDateTime,
  differenceInDays,
  isValidDateString,
  timeToMinutes,
} from "../../utils/dateTime.js";
import { isObjectIdString, toObjectId } from "../../utils/objectId.js";
import {
  buildPaginationMeta,
  type PaginationMeta,
} from "../../utils/pagination.js";
import { providersCollection } from "../provider/provider.model.js";
import type {
  ConsultationMode,
  ProviderDocument,
} from "../provider/provider.interface.js";
import { slotsCollection } from "./slot.model.js";
import type {
  OperatorSlotDTO,
  PublicSlotDTO,
  SlotAvailabilityDayDTO,
  SlotClinicSummaryDTO,
  SlotDocument,
  SlotStatus,
} from "./slot.interface.js";
import type {
  CreateSlotInput,
  CreateSlotsBulkInput,
  OperatorSlotListQuery,
  PublicDoctorAvailabilityQuery,
  UpdateSlotInput,
} from "./slot.validation.js";

const MAX_AVAILABILITY_RANGE_DAYS = 31;

interface ResolvedSlotTiming {
  startMinutes: number;
  endMinutes: number;
  startAt: Date;
  endAt: Date;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function validateDateOrThrow(date: string): void {
  if (!isValidDateString(date)) {
    throw new ApiError(400, "Enter a valid calendar date (YYYY-MM-DD).");
  }
}

function resolveSlotTiming(
  date: string,
  startTime: string,
  endTime: string,
  options: { requireFuture: boolean },
): ResolvedSlotTiming {
  validateDateOrThrow(date);
  const startMinutes = timeToMinutes(startTime);
  const endMinutes = timeToMinutes(endTime);
  if (startMinutes === null || endMinutes === null) {
    throw new ApiError(400, "Enter valid start and end times (HH:mm).");
  }
  if (endMinutes <= startMinutes) {
    throw new ApiError(400, "End time must be after start time.");
  }

  const startAt = buildLocalDateTime(date, startMinutes);
  const endAt = buildLocalDateTime(date, endMinutes);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    throw new ApiError(400, "Enter a valid date and time.");
  }
  if (options.requireFuture && startAt.getTime() <= Date.now()) {
    throw new ApiError(400, "Slots must be scheduled in the future.");
  }
  return { startMinutes, endMinutes, startAt, endAt };
}

function resolveClinicId(provider: ProviderDocument): ObjectId | null {
  if (provider.providerType === "clinic") return provider._id;
  return provider.clinicId ?? null;
}

function assertModeAllowed(provider: ProviderDocument, mode: ConsultationMode): void {
  if (!provider.consultationModes.includes(mode)) {
    throw new ApiError(
      400,
      `Your provider profile does not offer ${mode === "online" ? "online" : "in-person"} consultations.`,
    );
  }
}

export async function getOwnProvider(ownerId: ObjectId): Promise<ProviderDocument> {
  const provider = await providersCollection().findOne({ ownerId });
  if (!provider) {
    throw new ApiError(404, "You have not created a provider profile yet.");
  }
  return provider;
}

export async function getOwnEligibleProvider(ownerId: ObjectId): Promise<ProviderDocument> {
  const provider = await getOwnProvider(ownerId);
  if (provider.verificationStatus !== "approved" || !provider.isActive) {
    throw new ApiError(
      403,
      "Your provider profile must be approved and active before you can use this feature.",
    );
  }
  return provider;
}

async function findPublicDoctorDocument(idOrSlug: string): Promise<ProviderDocument> {
  const identifier = idOrSlug.trim();
  const filter: Filter<ProviderDocument> = {
    providerType: "doctor",
    verificationStatus: "approved",
    isActive: true,
  };
  if (isObjectIdString(identifier)) {
    filter._id = new ObjectId(identifier);
  } else {
    filter.slug = identifier.toLowerCase();
  }
  const doctor = await providersCollection().findOne(filter);
  if (!doctor) {
    throw new ApiError(404, "Doctor not found.");
  }
  return doctor;
}

async function buildClinicMap(
  clinicIds: Array<ObjectId | null>,
): Promise<Map<string, SlotClinicSummaryDTO>> {
  const uniqueIds = Array.from(
    new Map(
      clinicIds
        .filter((id): id is ObjectId => Boolean(id))
        .map((id) => [id.toHexString(), id]),
    ).values(),
  );
  if (uniqueIds.length === 0) return new Map();

  const clinics = await providersCollection()
    .find({ _id: { $in: uniqueIds } }, { projection: { name: 1 } })
    .toArray();

  const map = new Map<string, SlotClinicSummaryDTO>();
  for (const clinic of clinics) {
    map.set(clinic._id.toHexString(), {
      id: clinic._id.toHexString(),
      name: clinic.name,
    });
  }
  return map;
}

function toClinicSummary(
  clinicId: ObjectId | null,
  clinicMap: Map<string, SlotClinicSummaryDTO>,
): SlotClinicSummaryDTO | null {
  if (!clinicId) return null;
  return clinicMap.get(clinicId.toHexString()) ?? null;
}

function toPublicSlotDTO(
  doc: SlotDocument,
  now: Date,
  clinicMap: Map<string, SlotClinicSummaryDTO>,
): PublicSlotDTO {
  return {
    id: doc._id.toHexString(),
    date: doc.date,
    startTime: doc.startTime,
    endTime: doc.endTime,
    consultationFee: doc.consultationFee,
    mode: doc.mode,
    status: doc.status,
    available: doc.status === "available" && doc.startAt.getTime() > now.getTime(),
    clinic: toClinicSummary(doc.clinicId, clinicMap),
  };
}

function toOperatorSlotDTO(
  doc: SlotDocument,
  now: Date,
  clinicMap: Map<string, SlotClinicSummaryDTO>,
): OperatorSlotDTO {
  const isPast = doc.startAt.getTime() <= now.getTime();
  const editable = doc.status !== "booked" && !isPast;
  return {
    id: doc._id.toHexString(),
    providerId: doc.providerId.toHexString(),
    date: doc.date,
    startTime: doc.startTime,
    endTime: doc.endTime,
    consultationFee: doc.consultationFee,
    mode: doc.mode,
    status: doc.status,
    appointmentId: doc.appointmentId ? doc.appointmentId.toHexString() : null,
    clinic: toClinicSummary(doc.clinicId, clinicMap),
    isPast,
    canEdit: editable,
    canDelete: editable,
    canBlock: doc.status === "available" && !isPast,
    canUnblock: doc.status === "blocked" && !isPast,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

async function assertNoOverlap(
  providerId: ObjectId,
  date: string,
  startMinutes: number,
  endMinutes: number,
  options: { excludeSlotId?: ObjectId; label?: string } = {},
): Promise<void> {
  const filter: Filter<SlotDocument> = {
    providerId,
    date,
    startMinutes: { $lt: endMinutes },
    endMinutes: { $gt: startMinutes },
  };
  if (options.excludeSlotId) {
    filter._id = { $ne: options.excludeSlotId };
  }
  const existing = await slotsCollection().findOne(filter, {
    projection: { startTime: 1, endTime: 1 },
  });
  if (existing) {
    const prefix = options.label ? `${options.label} ` : "This slot ";
    throw new ApiError(
      409,
      `${prefix}overlaps with an existing slot (${existing.startTime}–${existing.endTime}).`,
    );
  }
}

async function mapOperatorSlot(
  doc: SlotDocument,
  now: Date,
): Promise<OperatorSlotDTO> {
  const clinicMap = await buildClinicMap([doc.clinicId]);
  return toOperatorSlotDTO(doc, now, clinicMap);
}

export async function listOperatorSlots(
  ownerId: ObjectId,
  query: OperatorSlotListQuery,
): Promise<{ slots: OperatorSlotDTO[]; pagination: PaginationMeta }> {
  const provider = await getOwnEligibleProvider(ownerId);
  const now = new Date();
  const filter: Filter<SlotDocument> = { providerId: provider._id };

  if (query.scope === "upcoming") {
    filter.startAt = { $gt: now };
  } else if (query.scope === "previous") {
    filter.startAt = { $lte: now };
  }
  if (query.status !== "all") {
    filter.status = query.status;
  }
  if (query.date) {
    validateDateOrThrow(query.date);
    filter.date = query.date;
  }

  const sort: Sort =
    query.scope === "previous"
      ? { startAt: -1, startTime: -1, _id: 1 }
      : { startAt: 1, startTime: 1, _id: 1 };
  const skip = (query.page - 1) * query.pageSize;

  const [total, docs] = await Promise.all([
    slotsCollection().countDocuments(filter),
    slotsCollection()
      .find(filter)
      .sort(sort)
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  const clinicMap = await buildClinicMap(docs.map((doc) => doc.clinicId));
  return {
    slots: docs.map((doc) => toOperatorSlotDTO(doc, now, clinicMap)),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function createOperatorSlot(
  ownerId: ObjectId,
  input: CreateSlotInput,
): Promise<OperatorSlotDTO> {
  const provider = await getOwnEligibleProvider(ownerId);
  assertModeAllowed(provider, input.mode);
  const timing = resolveSlotTiming(input.date, input.startTime, input.endTime, {
    requireFuture: true,
  });
  await assertNoOverlap(
    provider._id,
    input.date,
    timing.startMinutes,
    timing.endMinutes,
  );

  const now = new Date();
  const doc: SlotDocument = {
    _id: new ObjectId(),
    providerId: provider._id,
    ownerId,
    clinicId: resolveClinicId(provider),
    date: input.date,
    startTime: input.startTime,
    endTime: input.endTime,
    startMinutes: timing.startMinutes,
    endMinutes: timing.endMinutes,
    startAt: timing.startAt,
    endAt: timing.endAt,
    consultationFee: input.consultationFee,
    mode: input.mode,
    status: "available",
    appointmentId: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await slotsCollection().insertOne(doc);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, "A slot already exists at this date and start time.");
    }
    throw error;
  }
  return mapOperatorSlot(doc, now);
}

export async function createOperatorSlotsBulk(
  ownerId: ObjectId,
  input: CreateSlotsBulkInput,
): Promise<OperatorSlotDTO[]> {
  const provider = await getOwnEligibleProvider(ownerId);

  const prepared = input.slots.map((slot, index) => {
    assertModeAllowed(provider, slot.mode);
    const timing = resolveSlotTiming(slot.date, slot.startTime, slot.endTime, {
      requireFuture: true,
    });
    return { input: slot, timing, index };
  });

  // Reject overlaps within the submitted batch first.
  const byDate = new Map<string, typeof prepared>();
  for (const item of prepared) {
    const list = byDate.get(item.input.date) ?? [];
    list.push(item);
    byDate.set(item.input.date, list);
  }
  for (const [date, items] of byDate) {
    const sorted = [...items].sort(
      (a, b) => a.timing.startMinutes - b.timing.startMinutes,
    );
    for (let i = 1; i < sorted.length; i += 1) {
      const previous = sorted[i - 1]!;
      const current = sorted[i]!;
      if (current.timing.startMinutes < previous.timing.endMinutes) {
        throw new ApiError(
          409,
          `Slots #${previous.index + 1} and #${current.index + 1} on ${date} overlap.`,
        );
      }
    }
  }

  // Reject overlaps against already stored slots for the same provider.
  const existingSlots = await slotsCollection()
    .find(
      {
        providerId: provider._id,
        date: { $in: Array.from(byDate.keys()) },
      },
      { projection: { date: 1, startMinutes: 1, endMinutes: 1, startTime: 1, endTime: 1 } },
    )
    .toArray();

  for (const item of prepared) {
    const conflict = existingSlots.find(
      (existing) =>
        existing.date === item.input.date &&
        existing.startMinutes < item.timing.endMinutes &&
        existing.endMinutes > item.timing.startMinutes,
    );
    if (conflict) {
      throw new ApiError(
        409,
        `Slot #${item.index + 1} overlaps with an existing slot (${conflict.startTime}–${conflict.endTime}).`,
      );
    }
  }

  const now = new Date();
  const clinicId = resolveClinicId(provider);
  const docs: SlotDocument[] = prepared.map((item) => ({
    _id: new ObjectId(),
    providerId: provider._id,
    ownerId,
    clinicId,
    date: item.input.date,
    startTime: item.input.startTime,
    endTime: item.input.endTime,
    startMinutes: item.timing.startMinutes,
    endMinutes: item.timing.endMinutes,
    startAt: item.timing.startAt,
    endAt: item.timing.endAt,
    consultationFee: item.input.consultationFee,
    mode: item.input.mode,
    status: "available",
    appointmentId: null,
    createdAt: now,
    updatedAt: now,
  }));

  try {
    await slotsCollection().insertMany(docs, { ordered: true });
  } catch (error) {
    await slotsCollection()
      .deleteMany({ _id: { $in: docs.map((doc) => doc._id) } })
      .catch(() => undefined);
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, "One or more slots already exist at the same date and start time.");
    }
    throw error;
  }

  const clinicMap = await buildClinicMap([clinicId]);
  return docs.map((doc) => toOperatorSlotDTO(doc, now, clinicMap));
}

async function findOwnSlot(
  ownerId: ObjectId,
  slotId: string,
  options: { requireEligibleProvider?: boolean } = {},
): Promise<{ provider: ProviderDocument; slot: SlotDocument; objectId: ObjectId }> {
  const provider = options.requireEligibleProvider === false
    ? await getOwnProvider(ownerId)
    : await getOwnEligibleProvider(ownerId);
  const objectId = toObjectId(slotId, "Slot not found.");
  const slot = await slotsCollection().findOne({
    _id: objectId,
    providerId: provider._id,
  });
  if (!slot) {
    throw new ApiError(404, "Slot not found.");
  }
  return { provider, slot, objectId };
}

export async function updateOperatorSlot(
  ownerId: ObjectId,
  slotId: string,
  input: UpdateSlotInput,
): Promise<OperatorSlotDTO> {
  const { provider, slot, objectId } = await findOwnSlot(ownerId, slotId);
  if (slot.status === "booked") {
    throw new ApiError(409, "Booked slots cannot be edited.");
  }
  const now = new Date();
  if (slot.startAt.getTime() <= now.getTime()) {
    throw new ApiError(400, "Past slots cannot be edited.");
  }

  const nextDate = input.date ?? slot.date;
  const nextStartTime = input.startTime ?? slot.startTime;
  const nextEndTime = input.endTime ?? slot.endTime;
  const nextMode = input.mode ?? slot.mode;
  assertModeAllowed(provider, nextMode);
  const timing = resolveSlotTiming(nextDate, nextStartTime, nextEndTime, {
    requireFuture: true,
  });
  await assertNoOverlap(
    provider._id,
    nextDate,
    timing.startMinutes,
    timing.endMinutes,
    { excludeSlotId: objectId },
  );

  const updates: Partial<SlotDocument> = {
    date: nextDate,
    startTime: nextStartTime,
    endTime: nextEndTime,
    startMinutes: timing.startMinutes,
    endMinutes: timing.endMinutes,
    startAt: timing.startAt,
    endAt: timing.endAt,
    mode: nextMode,
    updatedAt: now,
  };
  if (input.consultationFee !== undefined) {
    updates.consultationFee = input.consultationFee;
  }

  let updated: SlotDocument | null;
  try {
    updated = await slotsCollection().findOneAndUpdate(
      {
        _id: objectId,
        providerId: provider._id,
        status: { $ne: "booked" },
        startAt: { $gt: now },
      },
      { $set: updates },
      { returnDocument: "after" },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, "A slot already exists at this date and start time.");
    }
    throw error;
  }
  if (!updated) {
    const current = await slotsCollection().findOne({
      _id: objectId,
      providerId: provider._id,
    });
    if (!current) throw new ApiError(404, "Slot not found.");
    if (current.status === "booked") {
      throw new ApiError(409, "Booked slots cannot be edited.");
    }
    throw new ApiError(400, "Past slots cannot be edited.");
  }
  return mapOperatorSlot(updated, now);
}

export async function deleteOperatorSlot(
  ownerId: ObjectId,
  slotId: string,
): Promise<void> {
  const { provider, slot, objectId } = await findOwnSlot(ownerId, slotId);
  const now = new Date();
  if (slot.status === "booked") {
    throw new ApiError(409, "Booked slots cannot be deleted.");
  }
  if (slot.startAt.getTime() <= now.getTime()) {
    throw new ApiError(400, "Past slots cannot be deleted.");
  }

  const deleted = await slotsCollection().findOneAndDelete({
    _id: objectId,
    providerId: provider._id,
    status: { $ne: "booked" },
    startAt: { $gt: now },
  });
  if (!deleted) {
    const current = await slotsCollection().findOne({
      _id: objectId,
      providerId: provider._id,
    });
    if (!current) throw new ApiError(404, "Slot not found.");
    if (current.status === "booked") {
      throw new ApiError(409, "Booked slots cannot be deleted.");
    }
    throw new ApiError(400, "Past slots cannot be deleted.");
  }
}

export async function setOperatorSlotBlocked(
  ownerId: ObjectId,
  slotId: string,
  blocked: boolean,
): Promise<OperatorSlotDTO> {
  const { provider, slot, objectId } = await findOwnSlot(ownerId, slotId);
  const actionLabel = blocked ? "blocked" : "unblocked";
  if (slot.status === "booked") {
    throw new ApiError(409, `Booked slots cannot be ${actionLabel}.`);
  }
  const now = new Date();
  if (slot.startAt.getTime() <= now.getTime()) {
    throw new ApiError(400, `Past slots cannot be ${actionLabel}.`);
  }
  if (blocked && slot.status === "blocked") {
    throw new ApiError(400, "This slot is already blocked.");
  }
  if (!blocked && slot.status === "available") {
    throw new ApiError(400, "This slot is already available.");
  }

  const expectedStatus: SlotStatus = blocked ? "available" : "blocked";
  const nextStatus: SlotStatus = blocked ? "blocked" : "available";
  const updated = await slotsCollection().findOneAndUpdate(
    {
      _id: objectId,
      providerId: provider._id,
      status: expectedStatus,
      startAt: { $gt: now },
    },
    { $set: { status: nextStatus, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (!updated) {
    throw new ApiError(409, "Slot status changed. Refresh and try again.");
  }
  return mapOperatorSlot(updated, now);
}

export async function listPublicDoctorAvailability(
  idOrSlug: string,
  query: PublicDoctorAvailabilityQuery,
): Promise<{ doctorId: string; dates: SlotAvailabilityDayDTO[] }> {
  const doctor = await findPublicDoctorDocument(idOrSlug);
  validateDateOrThrow(query.from);
  validateDateOrThrow(query.to);
  const rangeDays = differenceInDays(query.from, query.to);
  if (rangeDays === null || rangeDays < 0) {
    throw new ApiError(400, "The end date must be on or after the start date.");
  }
  if (rangeDays > MAX_AVAILABILITY_RANGE_DAYS) {
    throw new ApiError(
      400,
      `Availability can be requested for at most ${MAX_AVAILABILITY_RANGE_DAYS + 1} days at a time.`,
    );
  }

  const now = new Date();
  const slots = await slotsCollection()
    .find(
      {
        providerId: doctor._id,
        date: { $gte: query.from, $lte: query.to },
      },
      { projection: { date: 1, status: 1, startAt: 1 } },
    )
    .toArray();

  const counts = new Map<string, { total: number; available: number }>();
  for (const slot of slots) {
    const entry = counts.get(slot.date) ?? { total: 0, available: 0 };
    entry.total += 1;
    if (slot.status === "available" && slot.startAt.getTime() > now.getTime()) {
      entry.available += 1;
    }
    counts.set(slot.date, entry);
  }

  const dates: SlotAvailabilityDayDTO[] = [];
  for (let offset = 0; offset <= rangeDays; offset += 1) {
    const date = addDaysToDateString(query.from, offset);
    const entry = counts.get(date) ?? { total: 0, available: 0 };
    dates.push({
      date,
      totalSlots: entry.total,
      availableSlots: entry.available,
    });
  }

  return { doctorId: doctor._id.toHexString(), dates };
}

export async function listPublicDoctorSlots(
  idOrSlug: string,
  date: string,
): Promise<{ doctorId: string; date: string; slots: PublicSlotDTO[] }> {
  const doctor = await findPublicDoctorDocument(idOrSlug);
  validateDateOrThrow(date);
  const now = new Date();
  const docs = await slotsCollection()
    .find({ providerId: doctor._id, date })
    .sort({ startMinutes: 1, _id: 1 })
    .toArray();
  const clinicMap = await buildClinicMap(docs.map((doc) => doc.clinicId));
  return {
    doctorId: doctor._id.toHexString(),
    date,
    slots: docs.map((doc) => toPublicSlotDTO(doc, now, clinicMap)),
  };
}
