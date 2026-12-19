import express from "express";
import type { Express } from "express";
import { createApp } from "./app.js";
import { connectDatabase, getMongoClient } from "./config/database.js";
import { ensureIndexes } from "./config/indexes.js";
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
      applicationPromise = undefined;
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
