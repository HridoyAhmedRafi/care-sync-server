import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.route.js";
import { aiRouter } from "../modules/ai/ai.route.js";
import { appointmentRouter } from "../modules/appointment/appointment.route.js";
import { authRouter } from "../modules/auth/auth.route.js";
import { departmentRouter } from "../modules/department/department.route.js";
import { operatorRouter } from "../modules/operator/operator.route.js";
import { paymentRouter } from "../modules/payment/payment.route.js";
import {
  appointmentPrescriptionRouter,
  prescriptionRouter,
} from "../modules/prescription/prescription.route.js";
import { providerPublicRouter } from "../modules/provider/provider.route.js";
import {
  reviewPublicRouter,
  reviewRouter,
} from "../modules/review/review.route.js";
import { slotPublicRouter } from "../modules/slot/slot.route.js";
import { supportRouter } from "../modules/support/support.route.js";
import { patientRouter } from "../modules/patient/patient.route.js";
import { uploadRouter } from "../modules/upload/upload.route.js";
import { healthRouter } from "./health.route.js";

export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/operator", operatorRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/ai", aiRouter);
apiRouter.use("/appointments", appointmentPrescriptionRouter);
apiRouter.use("/appointments", appointmentRouter);
apiRouter.use("/prescriptions", prescriptionRouter);
apiRouter.use("/reviews", reviewRouter);
apiRouter.use("/payments", paymentRouter);
apiRouter.use("/departments", departmentRouter);
apiRouter.use("/uploads", uploadRouter);
apiRouter.use("/support", supportRouter);
apiRouter.use("/patient", patientRouter);
apiRouter.use(reviewPublicRouter);
apiRouter.use(providerPublicRouter);
apiRouter.use(slotPublicRouter);
