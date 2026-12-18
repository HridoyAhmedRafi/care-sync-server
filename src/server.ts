import { createApp } from "./app.js";
import {
  connectDatabase,
  disconnectDatabase,
  getMongoClient,
} from "./config/database.js";
import { ensureIndexes } from "./config/indexes.js";
import { env } from "./config/env.js";
import { createAuth } from "./lib/auth.js";
import { startPaymentExpiryWorker } from "./modules/payment/payment.worker.js";

async function bootstrap(): Promise<void> {
  const db = await connectDatabase();
  await ensureIndexes();
  const auth = createAuth(db, getMongoClient());

  const app = createApp(auth);
  const server = app.listen(env.PORT, () => {
    console.log(
      `CareSync API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
    );
  });
  const stopPaymentExpiryWorker = startPaymentExpiryWorker();

  const shutdown = async (signal: string) => {
    console.log(`${signal} received; shutting down gracefully.`);
    stopPaymentExpiryWorker();
    server.close(async (error) => {
      try {
        await disconnectDatabase();
      } finally {
        if (error) {
          console.error(error);
          process.exit(1);
        }
        process.exit(0);
      }
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((error) => {
  console.error("Failed to start CareSync API:", error);
  process.exit(1);
});
