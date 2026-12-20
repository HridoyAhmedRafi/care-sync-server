import type { ObjectId } from "mongodb";
import type { ConsultationMode } from "../provider/provider.interface.js";

export const PRESCRIPTION_COLLECTION = "prescriptions";

export const PRESCRIPTION_ELIGIBLE_STATUSES = ["in-progress", "completed"] as const;

export interface PrescriptionMedicine {
  name: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

export interface PrescriptionDocument {
  _id: ObjectId;
  appointmentId: ObjectId;
  appointmentCode: string;
  doctorId: ObjectId;
  doctorName: string;
  providerOwnerId: ObjectId;
  patientId: ObjectId;
  clinicId: ObjectId | null;
  diagnosis: string;
  consultationNotes: string;
  medicines: PrescriptionMedicine[];
  advice: string;
  followUpDate: string | null;
  issuedBy: ObjectId;
  issuedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PrescriptionPatientSummaryDTO {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  bio: string | null;
}

export interface PrescriptionAppointmentSummaryDTO {
  id: string;
  code: string;
  date: string;
  startTime: string;
  endTime: string;
  mode: ConsultationMode;
  status: string;
  providerName: string;
  clinicName: string | null;
}

export interface PrescriptionDTO {
  id: string;
  appointmentId: string;
  appointmentCode: string;
  doctorId: string;
  doctorName: string;
  patientId: string;
  clinicId: string | null;
  diagnosis: string;
  consultationNotes: string;
  medicines: PrescriptionMedicine[];
  advice: string;
  followUpDate: string | null;
  issuedAt: string;
  createdAt: string;
  updatedAt: string;
  appointment: PrescriptionAppointmentSummaryDTO | null;
  patient: PrescriptionPatientSummaryDTO | null;
}
