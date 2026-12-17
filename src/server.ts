import { createApp } from "./app.js";
import {
  connectDatabase,
  disconnectDatabase,
  isDatabaseConfigured,
} from "./config/database.js";
import { env } from "./config/env.js";

async function bootstrap(): Promise<void> {
  if (isDatabaseConfigured()) {
    await connectDatabase();
  } else {
    console.warn(
      "MONGODB_URI is not set; starting without a database connection.",
    );
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(
      `CareSync API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`,
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`${signal} received; shutting down gracefully.`);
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
