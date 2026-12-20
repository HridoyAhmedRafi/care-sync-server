import type { ObjectId } from "mongodb";
import type { PaymentStatus } from "../payment/payment.interface.js";
import type {
  ConsultationMode,
  ProviderType,
} from "../provider/provider.interface.js";

export const APPOINTMENT_COLLECTION = "appointments";

export type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "in-progress"
  | "completed"
  | "cancelled"
  | "no-show";

export type AppointmentActor = "patient" | "operator" | "system";

export interface AppointmentStatusEvent {
  status: AppointmentStatus;
  changedAt: Date;
  changedBy?: ObjectId;
  note?: string;
}

export interface AppointmentDocument {
  _id: ObjectId;
  code: string;
  slotId: ObjectId;
  symptoms: string | null;
  patientId: ObjectId;
  providerId: ObjectId;
  providerOwnerId: ObjectId;
  providerName: string;
  providerSlug: string;
  providerType: ProviderType;
  providerImage: string | null;
  departmentId: ObjectId | null;
  departmentName: string | null;
  clinicId: ObjectId | null;
  clinicName: string | null;
  date: string;
  startTime: string;
  endTime: string;
  startAt: Date;
  endAt: Date;
  mode: ConsultationMode;
  consultationFee: number;
  status: AppointmentStatus;
  paymentStatus: PaymentStatus;
  paymentDeadline: Date | null;
  paidAt: Date | null;
  latestTransactionId: ObjectId | null;
  cancelledAt: Date | null;
  cancelledBy: AppointmentActor | null;
  cancellationReason: string | null;
  statusHistory: AppointmentStatusEvent[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AppointmentProviderSummaryDTO {
  id: string;
  name: string;
  slug: string;
  providerType: ProviderType;
  image: string | null;
}

export interface AppointmentDepartmentDTO {
  id: string;
  name: string;
}

export interface AppointmentClinicDTO {
  id: string;
  name: string;
}

export interface AppointmentPatientSummaryDTO {
  id: string;
  name: string;
  email: string;
  image: string | null;
  phone: string | null;
  bio: string | null;
}

export interface AppointmentStatusEventDTO {
  status: AppointmentStatus;
  changedAt: string;
  note: string | null;
}

export interface AppointmentPrescriptionLinkDTO {
  id: string;
  issuedAt: string;
}

export interface AppointmentReviewLinkDTO {
  id: string;
  rating: number;
  isVisible: boolean;
}

export interface AppointmentSymptomLogDTO {
  appointmentId: string;
  appointmentCode: string;
  date: string;
  symptoms: string;
}

export interface AppointmentPrescriptionHistoryDTO {
  id: string;
  appointmentId: string;
  appointmentCode: string;
  issuedAt: string;
  diagnosis: string;
  consultationNotes: string;
  advice: string;
  followUpDate: string | null;
  medicines: {
    name: string;
    dosage: string;
    frequency: string;
    duration: string;
    instructions: string;
  }[];
}

export interface AppointmentMedicalContextDTO {
  patient: AppointmentPatientSummaryDTO | null;
  currentSymptoms: string | null;
  medicalHistory: string | null;
  symptomLogs: AppointmentSymptomLogDTO[];
  prescriptionHistory: AppointmentPrescriptionHistoryDTO[];
}

export interface AppointmentDTO {
  id: string;
  code: string;
  status: AppointmentStatus;
  symptoms: string | null;
  provider: AppointmentProviderSummaryDTO;
  department: AppointmentDepartmentDTO | null;
  clinic: AppointmentClinicDTO | null;
  patient?: AppointmentPatientSummaryDTO | null;
  date: string;
  startTime: string;
  endTime: string;
  mode: ConsultationMode;
  consultationFee: number;
  paymentStatus: PaymentStatus;
  paymentCurrency: string;
  paymentDeadline: string | null;
  paidAt: string | null;
  canPay: boolean;
  paymentExpired: boolean;
  latestTransactionId: string | null;
  cancelledAt: string | null;
  cancelledBy: AppointmentActor | null;
  cancellationReason: string | null;
  statusHistory: AppointmentStatusEventDTO[];
  prescription: AppointmentPrescriptionLinkDTO | null;
  review: AppointmentReviewLinkDTO | null;
  canCancel: boolean;
  createdAt: string;
  updatedAt: string;
}
