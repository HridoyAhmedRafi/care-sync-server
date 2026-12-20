import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  approveOperator,
  getOperators,
  getUsers,
  patchUserRole,
  rejectOperator,
} from "./admin.controller.js";
import {
  getAdminDepartments,
  patchDepartment,
  postDepartment,
  removeDepartment,
} from "../department/department.admin.controller.js";
import {
  approveAdminProvider,
  getAdminProvider,
  getAdminProviders,
  reactivateAdminProvider,
  rejectAdminProvider,
  suspendAdminProvider,
} from "../provider/provider.admin.controller.js";
import {
  getAdminAppointmentById,
  getAdminAppointments,
} from "../appointment/appointment.admin.controller.js";
import {
  getAdminTransactionById,
  getAdminTransactions,
} from "../payment/payment.admin.controller.js";
import {
  getAdminReviewById,
  getAdminReviews,
  patchAdminReviewVisibility,
} from "../review/review.controller.js";
import {
  getAdminAnalyticsDoctorsHandler,
  getAdminAnalyticsOverviewHandler,
  getAdminAnalyticsRevenueHandler,
} from "../analytics/analytics.controller.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("admin"));

adminRouter.get("/operators", asyncHandler(getOperators));
adminRouter.patch("/operators/:id/approve", asyncHandler(approveOperator));
adminRouter.patch("/operators/:id/reject", asyncHandler(rejectOperator));

adminRouter.get("/users", asyncHandler(getUsers));
adminRouter.patch("/users/:id/role", asyncHandler(patchUserRole));

adminRouter.get("/departments", asyncHandler(getAdminDepartments));
adminRouter.post("/departments", asyncHandler(postDepartment));
adminRouter.patch("/departments/:id", asyncHandler(patchDepartment));
adminRouter.delete("/departments/:id", asyncHandler(removeDepartment));

adminRouter.get("/providers", asyncHandler(getAdminProviders));
adminRouter.get("/providers/:id", asyncHandler(getAdminProvider));
adminRouter.patch("/providers/:id/approve", asyncHandler(approveAdminProvider));
adminRouter.patch("/providers/:id/reject", asyncHandler(rejectAdminProvider));
adminRouter.patch("/providers/:id/suspend", asyncHandler(suspendAdminProvider));
adminRouter.patch("/providers/:id/reactivate", asyncHandler(reactivateAdminProvider));

adminRouter.get("/appointments", asyncHandler(getAdminAppointments));
adminRouter.get("/appointments/:id", asyncHandler(getAdminAppointmentById));

adminRouter.get("/transactions", asyncHandler(getAdminTransactions));
adminRouter.get("/transactions/:id", asyncHandler(getAdminTransactionById));

adminRouter.get("/reviews", asyncHandler(getAdminReviews));
adminRouter.get("/reviews/:id", asyncHandler(getAdminReviewById));
adminRouter.patch("/reviews/:id/visibility", asyncHandler(patchAdminReviewVisibility));

adminRouter.get("/analytics/overview", asyncHandler(getAdminAnalyticsOverviewHandler));
adminRouter.get("/analytics/doctors", asyncHandler(getAdminAnalyticsDoctorsHandler));
adminRouter.get("/analytics/revenue", asyncHandler(getAdminAnalyticsRevenueHandler));
