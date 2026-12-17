import { Router } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  getClinic,
  getClinics,
  getDoctor,
  getDoctors,
  getFeaturedSpecialistsController,
  getProviderLocations,
} from "./provider.controller.js";

export const providerPublicRouter = Router();

providerPublicRouter.get("/doctors", asyncHandler(getDoctors));
providerPublicRouter.get("/doctors/:id", asyncHandler(getDoctor));
providerPublicRouter.get("/clinics", asyncHandler(getClinics));
providerPublicRouter.get("/clinics/:id", asyncHandler(getClinic));
providerPublicRouter.get("/featured/specialists", asyncHandler(getFeaturedSpecialistsController));
providerPublicRouter.get("/providers/locations", asyncHandler(getProviderLocations));
