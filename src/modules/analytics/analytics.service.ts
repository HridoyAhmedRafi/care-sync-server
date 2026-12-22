import { ObjectId, type Filter } from "mongodb";
import { PAYMENT_CURRENCY } from "../../lib/stripe.js";
import { buildPaginationMeta } from "../../utils/pagination.js";
import { appointmentsCollection } from "../appointment/appointment.model.js";
import type {
  AppointmentDocument,
  AppointmentStatus,
} from "../appointment/appointment.interface.js";
import { departmentsCollection } from "../department/department.model.js";
import { transactionsCollection } from "../payment/payment.model.js";
import type { TransactionDocument } from "../payment/payment.interface.js";
import { providersCollection } from "../provider/provider.model.js";
import type { ProviderDocument } from "../provider/provider.interface.js";
import { reviewsCollection } from "../review/review.model.js";
import type { ReviewDocument } from "../review/review.interface.js";
import { getOwnEligibleProvider } from "../slot/slot.service.js";
import { usersCollection } from "../user/user.service.js";
import type {
  AdminAnalyticsDoctorsDTO,
  AdminAnalyticsOverviewDTO,
  AdminAnalyticsRevenueDTO,
  AdminAnalyticsSummary,
  AnalyticsDateBasis,
  AppointmentTrendPoint,
  DepartmentPerformanceItem,
  DoctorRatingAnalyticsItem,
  MonthlyAppointmentVolumePoint,
  OperatorAnalyticsOverviewDTO,
  OperatorAnalyticsReportDTO,
  OperatorAnalyticsSummary,
  ProviderPerformanceItem,
  ProviderVerificationOverview,
  RevenueByProviderItem,
  RevenueTrendPoint,
  StatusCountItem,
  TrendGranularity,
} from "./analytics.interface.js";
import {
  buildTrendBuckets,
  resolveAnalyticsRange,
  toAnalyticsRangeInfo,
  trendBucketExpression,
  type ResolvedAnalyticsRange,
} from "./analytics.range.js";
import type {
  AdminAnalyticsDoctorsQuery,
  AnalyticsRangeQuery,
} from "./analytics.validation.js";

const APPOINTMENT_STATUSES: AppointmentStatus[] = [
  "pending",
  "confirmed",
  "in-progress",
  "completed",
  "cancelled",
  "no-show",
];

const DATE_BASIS: AnalyticsDateBasis = {
  appointments: "Appointment start date (startAt, UTC)",
  revenue: "Successful payment paid date (paidAt, UTC)",
  reviews: "Review submission date (createdAt, UTC)",
  timezone: "UTC",
};

const SNAPSHOT_METRICS = [
  "totalUsers",
  "totalPatients",
  "totalOperators",
  "totalDoctors",
  "totalClinics",
  "totalProviders",
  "providerVerification",
];

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function percentage(part: number, total: number): number {
  return total > 0 ? round2((part / total) * 100) : 0;
}

function emptyStatusCounts(): Record<AppointmentStatus, number> {
  return {
    pending: 0,
    confirmed: 0,
    "in-progress": 0,
    completed: 0,
    cancelled: 0,
    "no-show": 0,
  };
}

function toStatusBreakdown(
  counts: Record<AppointmentStatus, number>,
): StatusCountItem[] {
  return APPOINTMENT_STATUSES.map((status) => ({
    status,
    count: counts[status],
  }));
}

// ---------------------------------------------------------------------------
// Appointment aggregations
// ---------------------------------------------------------------------------

interface AppointmentStatusRow {
  _id: AppointmentStatus;
  count: number;
}

interface AppointmentTrendRow {
  _id: string;
  count: number;
}

interface AppointmentDepartmentRow {
  _id: { id: ObjectId | null; name: string };
  appointments: number;
  completed: number;
}

interface AppointmentFacetResult {
  statusCounts: AppointmentStatusRow[];
  trend: AppointmentTrendRow[];
  departments: AppointmentDepartmentRow[];
}

interface AppointmentFacets {
  counts: Record<AppointmentStatus, number>;
  total: number;
  trend: AppointmentTrendPoint[];
  topDepartments: DepartmentPerformanceItem[];
}

async function getAppointmentFacets(
  matchFilter: Filter<AppointmentDocument>,
  range: ResolvedAnalyticsRange,
  granularity: TrendGranularity = range.granularity,
): Promise<AppointmentFacets> {
  const rows = await appointmentsCollection()
    .aggregate<AppointmentFacetResult>([
      { $match: matchFilter },
      {
        $facet: {
          statusCounts: [
            { $group: { _id: "$status", count: { $sum: 1 } } },
            { $project: { _id: 1, count: 1 } },
          ],
          trend: [
            {
              $group: {
                _id: trendBucketExpression("startAt", granularity),
                count: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 1, count: 1 } },
          ],
          departments: [
            {
              $group: {
                _id: {
                  id: "$departmentId",
                  name: { $ifNull: ["$departmentName", "Unassigned"] },
                },
                appointments: { $sum: 1 },
                completed: {
                  $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
                },
              },
            },
            { $sort: { appointments: -1, "_id.name": 1 } },
            { $limit: 5 },
            { $project: { _id: 1, appointments: 1, completed: 1 } },
          ],
        },
      },
    ])
    .toArray();

  const facet = rows[0] ?? { statusCounts: [], trend: [], departments: [] };
  const counts = emptyStatusCounts();
  for (const row of facet.statusCounts) {
    if (APPOINTMENT_STATUSES.includes(row._id)) {
      counts[row._id] = row.count;
    }
  }
  const total = APPOINTMENT_STATUSES.reduce(
    (sum, status) => sum + counts[status],
    0,
  );

  const trendMap = new Map(facet.trend.map((row) => [row._id, row.count]));
  const buckets = buildTrendBuckets(range.from, range.to, granularity);
  const trend: AppointmentTrendPoint[] = buckets.map((bucket) => ({
    bucket,
    count: trendMap.get(bucket) ?? 0,
  }));

  const topDepartments: DepartmentPerformanceItem[] = facet.departments.map(
    (row) => ({
      departmentId: row._id.id ? row._id.id.toHexString() : null,
      departmentName: row._id.name || "Unassigned",
      appointments: row.appointments,
      completed: row.completed,
      completionRate: percentage(row.completed, row.appointments),
    }),
  );

  return { counts, total, trend, topDepartments };
}

interface AppointmentProviderRow {
  _id: ObjectId;
  total: number;
  completed: number;
  cancelled: number;
}

interface AppointmentProviderStats {
  total: number;
  completed: number;
  cancelled: number;
}

async function getAppointmentStatsByProvider(
  range: ResolvedAnalyticsRange,
): Promise<Map<string, AppointmentProviderStats>> {
  const rows = await appointmentsCollection()
    .aggregate<AppointmentProviderRow>([
      {
        $match: {
          startAt: {
            $gte: range.fromDate,
            $lt: range.toDateExclusive,
          },
        },
      },
      {
        $group: {
          _id: "$providerId",
          total: { $sum: 1 },
          completed: {
            $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
          },
          cancelled: {
            $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] },
          },
        },
      },
      { $project: { _id: 1, total: 1, completed: 1, cancelled: 1 } },
    ])
    .toArray();

  return new Map(
    rows.map((row) => [
      row._id.toHexString(),
      {
        total: row.total,
        completed: row.completed,
        cancelled: row.cancelled,
      },
    ]),
  );
}

// ---------------------------------------------------------------------------
// Revenue aggregations (trusted successful payments only, deduped per appointment)
// ---------------------------------------------------------------------------

interface RevenueTotalsRow {
  _id: null;
  totalRevenue: number;
  paidPayments: number;
}

interface RevenueTrendRow {
  _id: string;
  revenue: number;
  payments: number;
}

interface RevenueProviderRow {
  _id: ObjectId;
  providerName: string;
  revenue: number;
  paidPayments: number;
}

interface RevenueFacetResult {
  totals: RevenueTotalsRow[];
  trend: RevenueTrendRow[];
  byProvider: RevenueProviderRow[];
}

interface RevenueFacets {
  totalRevenue: number;
  paidPayments: number;
  trend: RevenueTrendPoint[];
  byProvider: RevenueByProviderItem[];
}

async function getRevenueFacets(
  matchFilter: Filter<TransactionDocument>,
  range: ResolvedAnalyticsRange,
): Promise<RevenueFacets> {
  const rows = await transactionsCollection()
    .aggregate<RevenueFacetResult>([
      { $match: matchFilter },
      // Guard against anomalous duplicate paid records for the same appointment.
      {
        $group: {
          _id: "$appointmentId",
          providerId: { $first: "$providerId" },
          providerName: { $first: "$providerName" },
          amount: { $max: "$amount" },
          paidAt: { $min: "$paidAt" },
        },
      },
      {
        $project: {
          providerId: 1,
          providerName: 1,
          amount: 1,
          paidAt: 1,
        },
      },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalRevenue: { $sum: "$amount" },
                paidPayments: { $sum: 1 },
              },
            },
            { $project: { _id: 1, totalRevenue: 1, paidPayments: 1 } },
          ],
          trend: [
            {
              $group: {
                _id: trendBucketExpression("paidAt", range.granularity),
                revenue: { $sum: "$amount" },
                payments: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 1, revenue: 1, payments: 1 } },
          ],
          byProvider: [
            {
              $group: {
                _id: "$providerId",
                providerName: { $first: "$providerName" },
                revenue: { $sum: "$amount" },
                paidPayments: { $sum: 1 },
              },
            },
            { $sort: { revenue: -1, _id: 1 } },
            {
              $project: {
                _id: 1,
                providerName: 1,
                revenue: 1,
                paidPayments: 1,
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const facet = rows[0] ?? { totals: [], trend: [], byProvider: [] };
  const totals = facet.totals[0];
  const trendMap = new Map(facet.trend.map((row) => [row._id, row]));
  const buckets = buildTrendBuckets(range.from, range.to, range.granularity);
  const trend: RevenueTrendPoint[] = buckets.map((bucket) => {
    const row = trendMap.get(bucket);
    return {
      bucket,
      revenue: round2(row?.revenue ?? 0),
      payments: row?.payments ?? 0,
    };
  });

  return {
    totalRevenue: round2(totals?.totalRevenue ?? 0),
    paidPayments: totals?.paidPayments ?? 0,
    trend,
    byProvider: facet.byProvider.map((row) => ({
      providerId: row._id.toHexString(),
      providerName: row.providerName || "Unknown provider",
      revenue: round2(row.revenue),
      paidPayments: row.paidPayments,
    })),
  };
}

// ---------------------------------------------------------------------------
// Review aggregations (visible reviews only)
// ---------------------------------------------------------------------------

interface ReviewSummaryRow {
  _id: null;
  averageRating: number;
  totalReviews: number;
}

interface ReviewSummary {
  averageRating: number;
  totalReviews: number;
}

async function getReviewSummary(
  matchFilter: Filter<ReviewDocument>,
): Promise<ReviewSummary> {
  const rows = await reviewsCollection()
    .aggregate<ReviewSummaryRow>([
      { $match: matchFilter },
      {
        $group: {
          _id: null,
          averageRating: { $avg: "$rating" },
          totalReviews: { $sum: 1 },
        },
      },
      { $project: { _id: 1, averageRating: 1, totalReviews: 1 } },
    ])
    .toArray();
  const row = rows[0];
  return {
    averageRating: row ? round2(row.averageRating) : 0,
    totalReviews: row?.totalReviews ?? 0,
  };
}

interface ReviewProviderRow {
  _id: ObjectId;
  averageRating: number;
  totalReviews: number;
}

async function getReviewStatsByProvider(
  range: ResolvedAnalyticsRange,
  doctorIds?: ObjectId[],
): Promise<Map<string, ReviewSummary>> {
  if (doctorIds && doctorIds.length === 0) return new Map();

  const matchFilter: Filter<ReviewDocument> = {
    isVisible: true,
    createdAt: {
      $gte: range.fromDate,
      $lt: range.toDateExclusive,
    },
  };
  if (doctorIds) {
    matchFilter.doctorId = { $in: doctorIds };
  }

  const rows = await reviewsCollection()
    .aggregate<ReviewProviderRow>([
      { $match: matchFilter },
      {
        $group: {
          _id: "$doctorId",
          averageRating: { $avg: "$rating" },
          totalReviews: { $sum: 1 },
        },
      },
      { $project: { _id: 1, averageRating: 1, totalReviews: 1 } },
    ])
    .toArray();

  return new Map(
    rows.map((row) => [
      row._id.toHexString(),
      {
        averageRating: round2(row.averageRating),
        totalReviews: row.totalReviews,
      },
    ]),
  );
}

// ---------------------------------------------------------------------------
// Users, providers and departments
// ---------------------------------------------------------------------------

interface UserCountsFacet {
  byRole: Array<{ _id: string; count: number }>;
}

async function getUserRoleCounts(): Promise<Record<string, number>> {
  const rows = await usersCollection()
    .aggregate<UserCountsFacet>([
      {
        $facet: {
          byRole: [
            {
              $group: {
                _id: { $ifNull: ["$role", "user"] },
                count: { $sum: 1 },
              },
            },
            { $project: { _id: 1, count: 1 } },
          ],
        },
      },
    ])
    .toArray();
  const counts: Record<string, number> = {};
  for (const row of rows[0]?.byRole ?? []) {
    counts[row._id] = row.count;
  }
  return counts;
}

interface ProviderCountsFacet {
  byStatus: Array<{
    _id: string;
    count: number;
    active: number;
  }>;
  byType: Array<{ _id: string; count: number }>;
}

interface ProviderCounts {
  totalProviders: number;
  totalDoctors: number;
  totalClinics: number;
  verification: ProviderVerificationOverview;
}

async function getProviderCounts(): Promise<ProviderCounts> {
  const rows = await providersCollection()
    .aggregate<ProviderCountsFacet>([
      {
        $facet: {
          byStatus: [
            {
              $group: {
                _id: "$verificationStatus",
                count: { $sum: 1 },
                active: { $sum: { $cond: ["$isActive", 1, 0] } },
              },
            },
            { $project: { _id: 1, count: 1, active: 1 } },
          ],
          byType: [
            {
              $group: {
                _id: "$providerType",
                count: { $sum: 1 },
              },
            },
            { $project: { _id: 1, count: 1 } },
          ],
        },
      },
    ])
    .toArray();
  const facet = rows[0] ?? { byStatus: [], byType: [] };
  const verification: ProviderVerificationOverview = {
    totalProviders: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    suspended: 0,
    active: 0,
  };
  for (const row of facet.byStatus) {
    verification.totalProviders += row.count;
    verification.active += row.active;
    if (
      row._id === "pending" ||
      row._id === "approved" ||
      row._id === "rejected" ||
      row._id === "suspended"
    ) {
      verification[row._id] = row.count;
    }
  }
  let totalDoctors = 0;
  let totalClinics = 0;
  for (const row of facet.byType) {
    if (row._id === "doctor") totalDoctors = row.count;
    if (row._id === "clinic") totalClinics = row.count;
  }
  return {
    totalProviders: verification.totalProviders,
    totalDoctors,
    totalClinics,
    verification,
  };
}

async function getDepartmentNameMap(): Promise<Map<string, string>> {
  const docs = await departmentsCollection()
    .find({}, { projection: { name: 1 } })
    .toArray();
  return new Map(docs.map((doc) => [doc._id.toHexString(), doc.name]));
}

// ---------------------------------------------------------------------------
// Operator analytics
// ---------------------------------------------------------------------------

export async function getOperatorAnalyticsOverview(
  ownerId: ObjectId,
  query: AnalyticsRangeQuery,
): Promise<OperatorAnalyticsOverviewDTO> {
  // Operator identity is always derived from the authenticated owner; the
  // provider must be approved and active to access analytics.
  const provider = await getOwnEligibleProvider(ownerId);
  const range = resolveAnalyticsRange(query.range, query.from, query.to);

  const appointmentMatch: Filter<AppointmentDocument> = {
    providerId: provider._id,
    startAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };
  const paidMatch: Filter<TransactionDocument> = {
    providerId: provider._id,
    status: "paid",
    paidAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };
  const reviewMatch: Filter<ReviewDocument> = {
    doctorId: provider._id,
    isVisible: true,
    createdAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };

  const [appointmentFacets, revenueFacets, reviewSummary] = await Promise.all([
    getAppointmentFacets(appointmentMatch, range),
    getRevenueFacets(paidMatch, range),
    getReviewSummary(reviewMatch),
  ]);

  const { counts, total } = appointmentFacets;
  const summary: OperatorAnalyticsSummary = {
    totalAppointments: total,
    pendingAppointments: counts.pending,
    confirmedAppointments: counts.confirmed,
    inProgressAppointments: counts["in-progress"],
    completedAppointments: counts.completed,
    cancelledAppointments: counts.cancelled,
    noShowAppointments: counts["no-show"],
    completionRate: percentage(counts.completed, total),
    totalRevenue: revenueFacets.totalRevenue,
    currency: PAYMENT_CURRENCY,
    paidPayments: revenueFacets.paidPayments,
    averageRating: reviewSummary.averageRating,
    totalReviews: reviewSummary.totalReviews,
  };

  return {
    scope: {
      providerId: provider._id.toHexString(),
      providerName: provider.name,
      providerType: provider.providerType,
      verificationStatus: provider.verificationStatus,
      isActive: provider.isActive,
    },
    range: toAnalyticsRangeInfo(range),
    dateBasis: DATE_BASIS,
    summary,
    statusBreakdown: toStatusBreakdown(counts),
    appointmentTrend: appointmentFacets.trend,
    revenueTrend: revenueFacets.trend,
    topDepartments: appointmentFacets.topDepartments,
  };
}

interface RatingDoctorTarget {
  _id: ObjectId;
  name: string;
}

async function getOperatorRatingDoctors(
  provider: ProviderDocument,
): Promise<RatingDoctorTarget[]> {
  if (provider.providerType === "doctor") {
    return [{ _id: provider._id, name: provider.name }];
  }

  const doctors = await providersCollection()
    .find(
      {
        providerType: "doctor",
        clinicId: provider._id,
        verificationStatus: "approved",
        isActive: true,
      },
      { projection: { _id: 1, name: 1 } },
    )
    .sort({ name: 1, _id: 1 })
    .toArray();

  return doctors.map((doctor) => ({
    _id: doctor._id,
    name: doctor.name,
  }));
}

export async function getOperatorAnalyticsReport(
  ownerId: ObjectId,
  query: AnalyticsRangeQuery,
): Promise<OperatorAnalyticsReportDTO> {
  // Operator identity is always derived from the authenticated owner; the
  // provider must be approved and active to access analytics.
  const provider = await getOwnEligibleProvider(ownerId);
  const range = resolveAnalyticsRange(query.range, query.from, query.to);

  const appointmentMatch: Filter<AppointmentDocument> = {
    providerId: provider._id,
    startAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };
  const paidMatch: Filter<TransactionDocument> = {
    providerId: provider._id,
    status: "paid",
    paidAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };

  const ratingDoctors = await getOperatorRatingDoctors(provider);
  const ratingDoctorIds = ratingDoctors.map((doctor) => doctor._id);

  const [appointmentFacets, revenueFacets, reviewStats] = await Promise.all([
    getAppointmentFacets(appointmentMatch, range, "month"),
    getRevenueFacets(paidMatch, range),
    getReviewStatsByProvider(range, ratingDoctorIds),
  ]);

  const monthlyAppointmentVolume: MonthlyAppointmentVolumePoint[] =
    appointmentFacets.trend.map((point) => ({
      month: point.bucket,
      appointments: point.count,
    }));

  const ratingsByDoctor: DoctorRatingAnalyticsItem[] = ratingDoctors.map(
    (doctor) => {
      const stats = reviewStats.get(doctor._id.toHexString());
      return {
        doctorId: doctor._id.toHexString(),
        doctorName: doctor.name,
        averageRating: stats?.averageRating ?? 0,
        totalReviews: stats?.totalReviews ?? 0,
      };
    },
  );

  return {
    scope: {
      providerId: provider._id.toHexString(),
      providerName: provider.name,
      providerType: provider.providerType,
      verificationStatus: provider.verificationStatus,
      isActive: provider.isActive,
    },
    range: toAnalyticsRangeInfo(range),
    dateBasis: DATE_BASIS,
    totalRevenue: revenueFacets.totalRevenue,
    currency: PAYMENT_CURRENCY,
    paidPayments: revenueFacets.paidPayments,
    monthlyAppointmentVolume,
    ratingsByDoctor,
  };
}

// ---------------------------------------------------------------------------
// Admin analytics
// ---------------------------------------------------------------------------

interface ProviderPerformanceStats {
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  totalRevenue: number;
  paidPayments: number;
  averageRating: number;
  totalReviews: number;
}

function buildProviderPerformanceItem(
  doc: Pick<
    ProviderDocument,
    | "_id"
    | "name"
    | "providerType"
    | "verificationStatus"
    | "isActive"
    | "departmentIds"
  >,
  stats: ProviderPerformanceStats,
  departmentNames: Map<string, string>,
): ProviderPerformanceItem {
  return {
    providerId: doc._id.toHexString(),
    name: doc.name,
    providerType: doc.providerType,
    verificationStatus: doc.verificationStatus,
    isActive: doc.isActive,
    departments: (doc.departmentIds ?? [])
      .map((id) => departmentNames.get(id.toHexString()))
      .filter((name): name is string => Boolean(name)),
    totalAppointments: stats.totalAppointments,
    completedAppointments: stats.completedAppointments,
    cancelledAppointments: stats.cancelledAppointments,
    completionRate: percentage(stats.completedAppointments, stats.totalAppointments),
    totalRevenue: round2(stats.totalRevenue),
    currency: PAYMENT_CURRENCY,
    paidPayments: stats.paidPayments,
    averageRating: round2(stats.averageRating),
    totalReviews: stats.totalReviews,
  };
}

export async function getAdminAnalyticsOverview(
  query: AnalyticsRangeQuery,
): Promise<AdminAnalyticsOverviewDTO> {
  const range = resolveAnalyticsRange(query.range, query.from, query.to);

  const appointmentMatch: Filter<AppointmentDocument> = {
    startAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };
  const paidMatch: Filter<TransactionDocument> = {
    status: "paid",
    paidAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };
  const reviewMatch: Filter<ReviewDocument> = {
    isVisible: true,
    createdAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
  };

  const [
    userRoleCounts,
    providerCounts,
    appointmentFacets,
    revenueFacets,
    reviewSummary,
    appointmentProviderStats,
    reviewProviderStats,
  ] = await Promise.all([
    getUserRoleCounts(),
    getProviderCounts(),
    getAppointmentFacets(appointmentMatch, range),
    getRevenueFacets(paidMatch, range),
    getReviewSummary(reviewMatch),
    getAppointmentStatsByProvider(range),
    getReviewStatsByProvider(range),
  ]);

  const totalUsers = Object.values(userRoleCounts).reduce(
    (sum, count) => sum + count,
    0,
  );
  const { counts, total } = appointmentFacets;
  const activeAppointments =
    counts.pending + counts.confirmed + counts["in-progress"];

  const summary: AdminAnalyticsSummary = {
    totalUsers,
    totalPatients: userRoleCounts.user ?? 0,
    totalOperators: userRoleCounts.operator ?? 0,
    totalDoctors: providerCounts.totalDoctors,
    totalClinics: providerCounts.totalClinics,
    totalProviders: providerCounts.totalProviders,
    totalAppointments: total,
    activeAppointments,
    pendingAppointments: counts.pending,
    confirmedAppointments: counts.confirmed,
    inProgressAppointments: counts["in-progress"],
    completedAppointments: counts.completed,
    cancelledAppointments: counts.cancelled,
    noShowAppointments: counts["no-show"],
    completionRate: percentage(counts.completed, total),
    totalRevenue: revenueFacets.totalRevenue,
    currency: PAYMENT_CURRENCY,
    paidPayments: revenueFacets.paidPayments,
    averageRating: reviewSummary.averageRating,
    totalReviews: reviewSummary.totalReviews,
  };

  const revenueByProvider = new Map(
    revenueFacets.byProvider.map((row) => [row.providerId, row]),
  );
  const providerIds = new Set<string>([
    ...appointmentProviderStats.keys(),
    ...revenueByProvider.keys(),
    ...reviewProviderStats.keys(),
  ]);
  const rankedProviders = [...providerIds]
    .map((providerId) => {
      const appts = appointmentProviderStats.get(providerId);
      const revenue = revenueByProvider.get(providerId);
      const reviews = reviewProviderStats.get(providerId);
      const stats: ProviderPerformanceStats = {
        totalAppointments: appts?.total ?? 0,
        completedAppointments: appts?.completed ?? 0,
        cancelledAppointments: appts?.cancelled ?? 0,
        totalRevenue: revenue?.revenue ?? 0,
        paidPayments: revenue?.paidPayments ?? 0,
        averageRating: reviews?.averageRating ?? 0,
        totalReviews: reviews?.totalReviews ?? 0,
      };
      return { providerId, stats };
    })
    .sort(
      (a, b) =>
        b.stats.totalAppointments - a.stats.totalAppointments ||
        b.stats.totalRevenue - a.stats.totalRevenue ||
        b.stats.totalReviews - a.stats.totalReviews ||
        a.providerId.localeCompare(b.providerId),
    )
    .slice(0, 5);

  let topProviders: ProviderPerformanceItem[] = [];
  if (rankedProviders.length > 0) {
    const [providerDocs, departmentNames] = await Promise.all([
      providersCollection()
        .find(
          { _id: { $in: rankedProviders.map((item) => new ObjectId(item.providerId)) } },
          {
            projection: {
              name: 1,
              providerType: 1,
              verificationStatus: 1,
              isActive: 1,
              departmentIds: 1,
            },
          },
        )
        .toArray(),
      getDepartmentNameMap(),
    ]);
    const docMap = new Map(
      providerDocs.map((doc) => [doc._id.toHexString(), doc]),
    );
    topProviders = rankedProviders
      .map((item) => {
        const doc = docMap.get(item.providerId);
        if (!doc) return null;
        return buildProviderPerformanceItem(doc, item.stats, departmentNames);
      })
      .filter((item): item is ProviderPerformanceItem => Boolean(item));
  }

  return {
    range: toAnalyticsRangeInfo(range),
    dateBasis: DATE_BASIS,
    snapshotMetrics: SNAPSHOT_METRICS,
    summary,
    appointmentTrend: appointmentFacets.trend,
    revenueTrend: revenueFacets.trend,
    topDepartments: appointmentFacets.topDepartments,
    providerVerification: providerCounts.verification,
    topProviders,
  };
}

interface ProviderPerformanceRow {
  _id: ObjectId;
  total: number;
  completed: number;
  cancelled: number;
}

interface ProviderRevenueRow {
  _id: ObjectId;
  totalRevenue: number;
  paidPayments: number;
}

export async function getAdminAnalyticsDoctors(
  query: AdminAnalyticsDoctorsQuery,
): Promise<AdminAnalyticsDoctorsDTO> {
  const range = resolveAnalyticsRange(query.range, query.from, query.to);

  const providerFilter: Filter<ProviderDocument> = {};
  if (query.providerType !== "all") {
    providerFilter.providerType = query.providerType;
  }
  if (query.verificationStatus !== "all") {
    providerFilter.verificationStatus = query.verificationStatus;
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, providerDocs] = await Promise.all([
    providersCollection().countDocuments(providerFilter),
    providersCollection()
      .find(providerFilter, {
        projection: {
          name: 1,
          providerType: 1,
          verificationStatus: 1,
          isActive: 1,
          departmentIds: 1,
        },
      })
      .sort({ name: 1, _id: 1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);

  const providerIds = providerDocs.map((doc) => doc._id);
  let appointmentRows: ProviderPerformanceRow[] = [];
  let revenueRows: ProviderRevenueRow[] = [];
  let reviewRows: ReviewProviderRow[] = [];
  let departmentNames = new Map<string, string>();

  if (providerIds.length > 0) {
    [appointmentRows, revenueRows, reviewRows, departmentNames] =
      await Promise.all([
        appointmentsCollection()
          .aggregate<ProviderPerformanceRow>([
            {
              $match: {
                providerId: { $in: providerIds },
                startAt: {
                  $gte: range.fromDate,
                  $lt: range.toDateExclusive,
                },
              },
            },
            {
              $group: {
                _id: "$providerId",
                total: { $sum: 1 },
                completed: {
                  $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
                },
                cancelled: {
                  $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] },
                },
              },
            },
            { $project: { _id: 1, total: 1, completed: 1, cancelled: 1 } },
          ])
          .toArray(),
        transactionsCollection()
          .aggregate<ProviderRevenueRow>([
            {
              $match: {
                providerId: { $in: providerIds },
                status: "paid",
                paidAt: {
                  $gte: range.fromDate,
                  $lt: range.toDateExclusive,
                },
              },
            },
            {
              $group: {
                _id: {
                  providerId: "$providerId",
                  appointmentId: "$appointmentId",
                },
                amount: { $max: "$amount" },
              },
            },
            { $project: { _id: 1, amount: 1 } },
            {
              $group: {
                _id: "$_id.providerId",
                totalRevenue: { $sum: "$amount" },
                paidPayments: { $sum: 1 },
              },
            },
            { $project: { _id: 1, totalRevenue: 1, paidPayments: 1 } },
          ])
          .toArray(),
        reviewsCollection()
          .aggregate<ReviewProviderRow>([
            {
              $match: {
                doctorId: { $in: providerIds },
                isVisible: true,
                createdAt: {
                  $gte: range.fromDate,
                  $lt: range.toDateExclusive,
                },
              },
            },
            {
              $group: {
                _id: "$doctorId",
                averageRating: { $avg: "$rating" },
                totalReviews: { $sum: 1 },
              },
            },
            { $project: { _id: 1, averageRating: 1, totalReviews: 1 } },
          ])
          .toArray(),
        getDepartmentNameMap(),
      ]);
  }

  const appointmentMap = new Map(
    appointmentRows.map((row) => [row._id.toHexString(), row]),
  );
  const revenueMap = new Map(
    revenueRows.map((row) => [row._id.toHexString(), row]),
  );
  const reviewMap = new Map(
    reviewRows.map((row) => [row._id.toHexString(), row]),
  );

  const providers: ProviderPerformanceItem[] = providerDocs.map((doc) => {
    const id = doc._id.toHexString();
    const appts = appointmentMap.get(id);
    const revenue = revenueMap.get(id);
    const reviews = reviewMap.get(id);
    const stats: ProviderPerformanceStats = {
      totalAppointments: appts?.total ?? 0,
      completedAppointments: appts?.completed ?? 0,
      cancelledAppointments: appts?.cancelled ?? 0,
      totalRevenue: revenue?.totalRevenue ?? 0,
      paidPayments: revenue?.paidPayments ?? 0,
      averageRating: reviews?.averageRating ?? 0,
      totalReviews: reviews?.totalReviews ?? 0,
    };
    return buildProviderPerformanceItem(doc, stats, departmentNames);
  });

  return {
    range: toAnalyticsRangeInfo(range),
    dateBasis: DATE_BASIS,
    providers,
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function getAdminAnalyticsRevenue(
  query: AnalyticsRangeQuery,
): Promise<AdminAnalyticsRevenueDTO> {
  const range = resolveAnalyticsRange(query.range, query.from, query.to);
  const revenueFacets = await getRevenueFacets(
    {
      status: "paid",
      paidAt: { $gte: range.fromDate, $lt: range.toDateExclusive },
    },
    range,
  );

  return {
    range: toAnalyticsRangeInfo(range),
    dateBasis: DATE_BASIS,
    summary: {
      totalRevenue: revenueFacets.totalRevenue,
      currency: PAYMENT_CURRENCY,
      paidPayments: revenueFacets.paidPayments,
      averagePayment:
        revenueFacets.paidPayments > 0
          ? round2(revenueFacets.totalRevenue / revenueFacets.paidPayments)
          : 0,
    },
    revenueTrend: revenueFacets.trend,
    byProvider: revenueFacets.byProvider.slice(0, 10),
  };
}
