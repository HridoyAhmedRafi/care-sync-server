import express from "express";
import type { Express } from "express";
import { createApp } from "./app.js";
import { connectDatabase, getMongoClient } from "./config/database.js";
import {
  ConfirmedAppointmentIndexSafetyError,
  ensureIndexes,
} from "./config/indexes.js";
import { createAuth } from "./lib/auth.js";
import { errorHandler } from "./middlewares/error.middleware.js";

let applicationPromise: Promise<Express> | undefined;

async function initializeApplication(): Promise<Express> {
  const database = await connectDatabase();
  await ensureIndexes();
  const auth = createAuth(database, getMongoClient());
  return createApp(auth);
}

function getApplication(): Promise<Express> {
  if (!applicationPromise) {
    applicationPromise = initializeApplication().catch((error: unknown) => {
      // Deterministic index-safety failures (duplicate data or an incorrect
      // existing index) require manual remediation. Keep the rejected promise
      // so subsequent requests do not re-run the expensive preflight audit on
      // every call; genuine transient initialization errors still retry.
      if (!(error instanceof ConfirmedAppointmentIndexSafetyError)) {
        applicationPromise = undefined;
      }
      throw error;
    });
  }

  return applicationPromise;
}

const app = express();

app.use(
  async (
    request: express.Request,
    response: express.Response,
    next: express.NextFunction,
  ) => {
    try {
      const application = await getApplication();
      application(request, response, next);
    } catch (error) {
      next(error);
    }
  },
);

app.use(errorHandler);

export default app;
