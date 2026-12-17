import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";

let client: MongoClient | null = null;
let database: Db | null = null;

export type DatabaseStatus = "connected" | "disconnected" | "not_configured";

export function isDatabaseConfigured(): boolean {
  return Boolean(env.MONGODB_URI);
}

export function getDatabaseStatus(): DatabaseStatus {
  if (!isDatabaseConfigured()) return "not_configured";
  return database ? "connected" : "disconnected";
}

export function getDatabase(): Db {
  if (!database) {
    throw new Error("Database is not connected. Call connectDatabase() first.");
  }
  return database;
}

export function getMongoClient(): MongoClient {
  if (!client) {
    throw new Error("MongoDB client is not initialized. Call connectDatabase() first.");
  }
  return client;
}

export async function connectDatabase(): Promise<Db> {
  if (database) return database;

  if (!env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured.");
  }

  if (!client) {
    client = new MongoClient(env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10_000,
    });
  }

  try {
    await client.connect();
    database = client.db(env.DB_NAME);
    console.log(`MongoDB connected (database: ${env.DB_NAME})`);
    return database;
  } catch (error) {
    await client.close().catch(() => undefined);
    client = null;
    database = null;
    throw error;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (!client) return;
  await client.close();
  client = null;
  database = null;
}
