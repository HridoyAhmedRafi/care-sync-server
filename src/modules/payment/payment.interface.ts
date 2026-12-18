import type { ObjectId } from "mongodb";

export const TRANSACTION_COLLECTION = "transactions";
export const STRIPE_EVENT_COLLECTION = "stripe_events";

export type PaymentStatus = "unpaid" | "paid" | "failed" | "expired";

export const PAYMENT_EXPIRED_CANCELLATION_REASON =
  "Payment not completed within 15 minutes.";

export const PAYMENT_EXPIRED_HISTORY_NOTE =
  "Payment window expired; appointment automatically cancelled.";

export interface TransactionDocument {
  _id: ObjectId;
  code: string;
  appointmentId: ObjectId;
  appointmentCode: string;
  slotId: ObjectId;
  patientId: ObjectId;
  providerId: ObjectId;
  providerName: string;
  /** Trusted consultation fee in major units (matches appointment.consultationFee). */
  amount: number;
  /** Stripe minor-unit amount (cents) derived server-side from amount. */
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  /** True only for the single open/unpaid checkout attempt for an appointment. */
  active: boolean;
  stripeCheckoutSessionId: string | null;
  checkoutUrl: string | null;
  stripePaymentIntentId: string | null;
  stripeEventId: string | null;
  failureReason: string | null;
  paymentDeadline: Date;
  createdAt: Date;
  updatedAt: Date;
  paidAt: Date | null;
  failedAt: Date | null;
  expiredAt: Date | null;
}

export interface StripeEventDocument {
  _id: ObjectId;
  eventId: string;
  type: string;
  processedAt: Date;
  createdAt: Date;
}

export interface TransactionPatientDTO {
  id: string;
  name: string;
  email: string;
}

export interface TransactionDTO {
  id: string;
  code: string;
  appointmentId: string;
  appointmentCode: string;
  slotId: string;
  patientId: string;
  providerId: string;
  providerName: string;
  patient?: TransactionPatientDTO | null;
  amount: number;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  stripeCheckoutSessionId: string | null;
  stripePaymentIntentId: string | null;
  stripeEventId: string | null;
  failureReason: string | null;
  paymentDeadline: string;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  failedAt: string | null;
  expiredAt: string | null;
}

export interface PaymentAppointmentSummaryDTO {
  id: string;
  code: string;
  status: string;
  paymentStatus: PaymentStatus;
  paymentDeadline: string | null;
  paidAt: string | null;
  providerName: string;
  date: string;
  startTime: string;
  endTime: string;
  mode: string;
  consultationFee: number;
  currency: string;
}

export interface AppointmentPaymentInfoDTO {
  appointmentId: string;
  appointmentCode: string;
  appointmentStatus: string;
  paymentStatus: PaymentStatus;
  paymentDeadline: string | null;
  paidAt: string | null;
  amount: number;
  currency: string;
  canPay: boolean;
  paymentExpired: boolean;
  activeTransaction: TransactionDTO | null;
  latestTransaction: TransactionDTO | null;
  serverTime: string;
}

export interface CheckoutSessionResultDTO {
  sessionId: string;
  transaction: TransactionDTO;
  appointment: PaymentAppointmentSummaryDTO;
  serverTime: string;
}

export interface CheckoutSessionResponseDTO {
  checkoutUrl: string;
  sessionId: string;
  reused: boolean;
  transaction: TransactionDTO;
  paymentDeadline: string;
}
