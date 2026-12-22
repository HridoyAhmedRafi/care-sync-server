import type { PaginationMeta } from "../../utils/pagination.js";
import type { AppointmentStatus } from "../appointment/appointment.interface.js";
import type {
  ProviderType,
  VerificationStatus,
} from "../provider/provider.interface.js";

export const ANALYTICS_RANGE_PRESETS = [
  "today",
  "7d",
  "30d",
  "month",
  "year",
  "custom",
] as const;

export type AnalyticsRangePreset = (typeof ANALYTICS_RANGE_PRESETS)[number];
export type TrendGranularity = "day" | "month";

export interface AnalyticsRangeInfo {
  preset: AnalyticsRangePreset;
  from: string;
  to: string;
  timezone: "UTC";
  days: number;
  granularity: TrendGranularity;
}

export interface AnalyticsDateBasis {
  appointments: string;
  revenue: string;
  reviews: string;
  timezone: "UTC";
}

export interface AppointmentTrendPoint {
  bucket: string;
  count: number;
}

export interface RevenueTrendPoint {
  bucket: string;
  revenue: number;
  payments: number;
}

export interface DepartmentPerformanceItem {
  departmentId: string | null;
  departmentName: string;
  appointments: number;
  completed: number;
  completionRate: number;
}

export interface StatusCountItem {
  status: AppointmentStatus;
  count: number;
}

export interface OperatorAnalyticsScope {
  providerId: string;
  providerName: string;
  providerType: ProviderType;
  verificationStatus: VerificationStatus;
  isActive: boolean;
}

export interface OperatorAnalyticsSummary {
  totalAppointments: number;
  pendingAppointments: number;
  confirmedAppointments: number;
  inProgressAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  completionRate: number;
  totalRevenue: number;
  currency: string;
  paidPayments: number;
  averageRating: number;
  totalReviews: number;
}

export interface OperatorAnalyticsOverviewDTO {
  scope: OperatorAnalyticsScope;
  range: AnalyticsRangeInfo;
  dateBasis: AnalyticsDateBasis;
  summary: OperatorAnalyticsSummary;
  statusBreakdown: StatusCountItem[];
  appointmentTrend: AppointmentTrendPoint[];
  revenueTrend: RevenueTrendPoint[];
  topDepartments: DepartmentPerformanceItem[];
}

export interface MonthlyAppointmentVolumePoint {
  month: string;
  appointments: number;
}

export interface DoctorRatingAnalyticsItem {
  doctorId: string;
  doctorName: string;
  averageRating: number;
  totalReviews: number;
}

export interface OperatorAnalyticsReportDTO {
  scope: OperatorAnalyticsScope;
  range: AnalyticsRangeInfo;
  dateBasis: AnalyticsDateBasis;
  totalRevenue: number;
  currency: string;
  paidPayments: number;
  monthlyAppointmentVolume: MonthlyAppointmentVolumePoint[];
  ratingsByDoctor: DoctorRatingAnalyticsItem[];
}

export interface AdminAnalyticsSummary {
  totalUsers: number;
  totalPatients: number;
  totalOperators: number;
  totalDoctors: number;
  totalClinics: number;
  totalProviders: number;
  totalAppointments: number;
  activeAppointments: number;
  pendingAppointments: number;
  confirmedAppointments: number;
  inProgressAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  completionRate: number;
  totalRevenue: number;
  currency: string;
  paidPayments: number;
  averageRating: number;
  totalReviews: number;
}

export interface ProviderVerificationOverview {
  totalProviders: number;
  pending: number;
  approved: number;
  rejected: number;
  suspended: number;
  active: number;
}

export interface ProviderPerformanceItem {
  providerId: string;
  name: string;
  providerType: ProviderType;
  verificationStatus: VerificationStatus;
  isActive: boolean;
  departments: string[];
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  completionRate: number;
  totalRevenue: number;
  currency: string;
  paidPayments: number;
  averageRating: number;
  totalReviews: number;
}

export interface AdminAnalyticsOverviewDTO {
  range: AnalyticsRangeInfo;
  dateBasis: AnalyticsDateBasis;
  snapshotMetrics: string[];
  summary: AdminAnalyticsSummary;
  appointmentTrend: AppointmentTrendPoint[];
  revenueTrend: RevenueTrendPoint[];
  topDepartments: DepartmentPerformanceItem[];
  providerVerification: ProviderVerificationOverview;
  topProviders: ProviderPerformanceItem[];
}

export interface AdminAnalyticsDoctorsDTO {
  range: AnalyticsRangeInfo;
  dateBasis: AnalyticsDateBasis;
  providers: ProviderPerformanceItem[];
  pagination: PaginationMeta;
}

export interface RevenueByProviderItem {
  providerId: string;
  providerName: string;
  revenue: number;
  paidPayments: number;
}

export interface AdminAnalyticsRevenueDTO {
  range: AnalyticsRangeInfo;
  dateBasis: AnalyticsDateBasis;
  summary: {
    totalRevenue: number;
    currency: string;
    paidPayments: number;
    averagePayment: number;
  };
  revenueTrend: RevenueTrendPoint[];
  byProvider: RevenueByProviderItem[];
}
