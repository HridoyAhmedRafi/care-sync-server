import type { ObjectId } from "mongodb";

export const REVIEW_COLLECTION = "reviews";

export const REVIEW_ELIGIBLE_APPOINTMENT_STATUS = "completed" as const;

export interface ReviewDocument {
  _id: ObjectId;
  appointmentId: ObjectId;
  appointmentCode: string;
  doctorId: ObjectId;
  doctorName: string;
  clinicId: ObjectId | null;
  patientId: ObjectId;
  rating: number;
  comment: string | null;
  isVisible: boolean;
  moderatedBy: ObjectId | null;
  moderatedAt: Date | null;
  moderationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  editedAt: Date | null;
}

export interface PublicReviewDTO {
  id: string;
  doctorId: string;
  rating: number;
  comment: string | null;
  reviewerName: string;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
}

export interface PatientReviewDTO {
  id: string;
  appointmentId: string;
  appointmentCode: string;
  doctorId: string;
  doctorName: string;
  clinicId: string | null;
  rating: number;
  comment: string | null;
  isVisible: boolean;
  moderationReason: string | null;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
}

export interface AdminReviewPatientDTO {
  id: string;
  name: string;
  email: string;
}

export interface AdminReviewDTO extends PatientReviewDTO {
  patientId: string;
  patient: AdminReviewPatientDTO | null;
  moderatedBy: string | null;
  moderatedAt: string | null;
}

export interface DoctorRatingSummaryDTO {
  averageRating: number;
  totalReviews: number;
}
