import { Router } from "express";
import { requireAuth, requireRole } from "../../middlewares/auth.middleware.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  getDoctorReviews,
  getMyReviews,
  patchMyReview,
  postReview,
} from "./review.controller.js";

export const reviewPublicRouter = Router();

reviewPublicRouter.get("/doctors/:id/reviews", asyncHandler(getDoctorReviews));

export const reviewRouter = Router();

reviewRouter.use(requireAuth, requireRole("user"));

reviewRouter.post("/", asyncHandler(postReview));
reviewRouter.get("/my", asyncHandler(getMyReviews));
reviewRouter.patch("/:id", asyncHandler(patchMyReview));
