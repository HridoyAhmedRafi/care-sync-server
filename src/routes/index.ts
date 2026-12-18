import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.route.js";
import { appointmentRouter } from "../modules/appointment/appointment.route.js";
import { authRouter } from "../modules/auth/auth.route.js";
import { departmentRouter } from "../modules/department/department.route.js";
import { operatorRouter } from "../modules/operator/operator.route.js";
import { paymentRouter } from "../modules/payment/payment.route.js";
import { providerPublicRouter } from "../modules/provider/provider.route.js";
import { slotPublicRouter } from "../modules/slot/slot.route.js";
import { uploadRouter } from "../modules/upload/upload.route.js";
import { healthRouter } from "./health.route.js";

export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/operator", operatorRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/appointments", appointmentRouter);
apiRouter.use("/payments", paymentRouter);
apiRouter.use("/departments", departmentRouter);
apiRouter.use("/uploads", uploadRouter);
apiRouter.use(providerPublicRouter);
apiRouter.use(slotPublicRouter);
