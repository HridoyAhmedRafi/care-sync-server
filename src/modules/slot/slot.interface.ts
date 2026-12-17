import type { ObjectId } from "mongodb";
import type { ConsultationMode } from "../provider/provider.interface.js";

export const SLOT_COLLECTION = "slots";

export type SlotStatus = "available" | "booked" | "blocked";

export interface SlotDocument {
  _id: ObjectId;
  providerId: ObjectId;
  ownerId: ObjectId;
  clinicId: ObjectId | null;
  date: string;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  startAt: Date;
  endAt: Date;
  consultationFee: number;
  mode: ConsultationMode;
  status: SlotStatus;
  appointmentId: ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SlotClinicSummaryDTO {
  id: string;
  name: string;
}

export interface PublicSlotDTO {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  consultationFee: number;
  mode: ConsultationMode;
  status: SlotStatus;
  available: boolean;
  clinic: SlotClinicSummaryDTO | null;
}

export interface OperatorSlotDTO {
  id: string;
  providerId: string;
  date: string;
  startTime: string;
  endTime: string;
  consultationFee: number;
  mode: ConsultationMode;
  status: SlotStatus;
  appointmentId: string | null;
  clinic: SlotClinicSummaryDTO | null;
  isPast: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canBlock: boolean;
  canUnblock: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SlotAvailabilityDayDTO {
  date: string;
  totalSlots: number;
  availableSlots: number;
}
