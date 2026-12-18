import type { Request, Response } from "express";
import { ObjectId } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import {
  createReview,
  getAdminReview,
  listAdminReviews,
  listPatientReviews,
  listPublicDoctorReviews,
  setReviewVisibility,
  updatePatientReview,
} from "./review.service.js";
import {
  adminReviewListQuerySchema,
  adminReviewVisibilitySchema,
  createReviewSchema,
  doctorReviewsQuerySchema,
  patientReviewListQuerySchema,
  updateReviewSchema,
} from "./review.validation.js";

function getAuthId(req: Request): ObjectId {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication required.");
  }
  return new ObjectId(req.authUser.id);
}

export async function postReview(req: Request, res: Response): Promise<void> {
  const input = parseWithSchema(
    createReviewSchema,
    req.body ?? {},
    "Invalid review details.",
  );
  const review = await createReview(getAuthId(req), input);
  sendSuccess(res, {
    statusCode: 201,
    message: "Review submitted successfully",
    data: { review },
  });
}

export async function patchMyReview(req: Request, res: Response): Promise<void> {
  const input = parseWithSchema(
    updateReviewSchema,
    req.body ?? {},
    "Invalid review update.",
  );
  const review = await updatePatientReview(
    getAuthId(req),
    String(req.params.id),
    input,
  );
  sendSuccess(res, {
    message: "Review updated successfully",
    data: { review },
  });
}

export async function getMyReviews(req: Request, res: Response): Promise<void> {
  const query = parseWithSchema(
    patientReviewListQuerySchema,
    req.query,
    "Invalid review list parameters.",
  );
  const result = await listPatientReviews(getAuthId(req), query);
  sendSuccess(res, {
    message: "Reviews retrieved successfully",
    data: result,
  });
}

export async function getDoctorReviews(req: Request, res: Response): Promise<void> {
  const query = parseWithSchema(
    doctorReviewsQuerySchema,
    req.query,
    "Invalid review list parameters.",
  );
  const result = await listPublicDoctorReviews(String(req.params.id), query);
  sendSuccess(res, {
    message: "Doctor reviews retrieved successfully",
    data: result,
  });
}

export async function getAdminReviews(req: Request, res: Response): Promise<void> {
  const query = parseWithSchema(
    adminReviewListQuerySchema,
    req.query,
    "Invalid review filter parameters.",
  );
  const result = await listAdminReviews(query);
  sendSuccess(res, {
    message: "Reviews retrieved successfully",
    data: result,
  });
}

export async function getAdminReviewById(req: Request, res: Response): Promise<void> {
  const review = await getAdminReview(String(req.params.id));
  sendSuccess(res, {
    message: "Review retrieved successfully",
    data: { review },
  });
}

export async function patchAdminReviewVisibility(
  req: Request,
  res: Response,
): Promise<void> {
  const input = parseWithSchema(
    adminReviewVisibilitySchema,
    req.body ?? {},
    "Invalid moderation request.",
  );
  const review = await setReviewVisibility(
    getAuthId(req),
    String(req.params.id),
    input,
  );
  sendSuccess(res, {
    message: input.isVisible ? "Review restored successfully" : "Review hidden successfully",
    data: { review },
  });
}
