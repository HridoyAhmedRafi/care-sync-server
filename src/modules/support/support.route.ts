import { Router } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { postSupportTicket } from "./support.controller.js";

export const supportRouter = Router();

supportRouter.post("/tickets", asyncHandler(postSupportTicket));
