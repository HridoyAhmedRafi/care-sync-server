import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.route.js";
import { authRouter } from "../modules/auth/auth.route.js";
import { operatorRouter } from "../modules/operator/operator.route.js";
import { healthRouter } from "./health.route.js";

export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/operator", operatorRouter);
apiRouter.use("/admin", adminRouter);
