import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../utils/sendResponse.js";
import { parseWithSchema } from "../../utils/validate.js";
import { toObjectId } from "../../utils/objectId.js";
import {
  getPublicProvider,
  listFeaturedSpecialists,
  listPublicDoctorsByClinic,
  listPublicLocations,
  listPublicProviders,
} from "./provider.service.js";
import { publicProviderListQuerySchema } from "./provider.validation.js";

const featuredQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(12).default(6),
});

export async function getDoctors(req: Request, res: Response): Promise<void> {
  const query = parseWithSchema(
    publicProviderListQuerySchema,
    req.query,
    "Invalid doctor search parameters.",
  );
  const { items, pagination } = await listPublicProviders("doctor", query);
  sendSuccess(res, {
    message: "Verified doctors retrieved successfully",
    data: { doctors: items, pagination },
  });
}

export async function getDoctor(req: Request, res: Response): Promise<void> {
  const doctor = await getPublicProvider(String(req.params.id), "doctor");
  sendSuccess(res, {
    message: "Doctor retrieved successfully",
    data: { doctor },
  });
}

export async function getClinics(req: Request, res: Response): Promise<void> {
  const query = parseWithSchema(
    publicProviderListQuerySchema,
    req.query,
    "Invalid clinic search parameters.",
  );
  const { items, pagination } = await listPublicProviders("clinic", query);
  sendSuccess(res, {
    message: "Verified clinics retrieved successfully",
    data: { clinics: items, pagination },
  });
}

export async function getClinic(req: Request, res: Response): Promise<void> {
  const clinic = await getPublicProvider(String(req.params.id), "clinic");
  const doctors = await listPublicDoctorsByClinic(
    toObjectId(clinic.id, "Clinic not found."),
  );
  sendSuccess(res, {
    message: "Clinic retrieved successfully",
    data: { clinic, doctors },
  });
}

export async function getFeaturedSpecialistsController(
  req: Request,
  res: Response,
): Promise<void> {
  const parsed = parseWithSchema(
    featuredQuerySchema,
    req.query,
    "Invalid featured specialist parameters.",
  );
  const specialists = await listFeaturedSpecialists(parsed.limit);
  sendSuccess(res, {
    message: "Featured specialists retrieved successfully",
    data: { specialists },
  });
}

export async function getProviderLocations(_req: Request, res: Response): Promise<void> {
  const locations = await listPublicLocations();
  sendSuccess(res, {
    message: "Provider locations retrieved successfully",
    data: { locations },
  });
}
