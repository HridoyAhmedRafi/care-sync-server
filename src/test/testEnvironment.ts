import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId, type Db } from "mongodb";

export interface TestAuthUser {
  userId: ObjectId;
  sessionId: ObjectId;
  token: string;
}

export interface TestEnvironment {
  mongo: MongoMemoryServer;
  db: Db;
  dbName: string;
  baseUrl: string;
  signToken(input: {
    userId: string;
    sessionId: string;
    role: string;
    approvalStatus: string;
    accountType: string;
  }): Promise<string>;
  createAuthUser(input: {
    role: "user" | "operator" | "admin";
    approvalStatus?: "pending" | "approved" | "rejected";
    accountType?: "patient" | "doctor";
    name?: string;
    email?: string;
  }): Promise<TestAuthUser>;
  close(): Promise<void>;
}

/**
 * Starts an isolated in-memory MongoDB instance and a local JWKS endpoint,
 * then configures the server environment before any app module is imported.
 */
export async function startTestEnvironment(): Promise<TestEnvironment> {
  const mongo = await MongoMemoryServer.create({
    binary: { version: "7.0.14" },
    instance: { launchTimeout: 60_000 },
  });

  const dbName = `caresync_test_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = "caresync-test-key";
  publicJwk.alg = "RS256";
  publicJwk.use = "sig";

  const jwksServer: Server = createServer((req, res) => {
    if (req.url === "/api/auth/jwks") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => {
    jwksServer.listen(0, "127.0.0.1", resolve);
  });
  const address = jwksServer.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  process.env.NODE_ENV = "test";
  process.env.MONGODB_URI = mongo.getUri();
  process.env.DB_NAME = dbName;
  process.env.BETTER_AUTH_URL = baseUrl;
  process.env.CLIENT_URL = "http://localhost:3000";
  process.env.BETTER_AUTH_SECRET = "caresync-test-secret";

  const { connectDatabase, disconnectDatabase } = await import(
    "../config/database.js"
  );
  const db = await connectDatabase();

  async function signToken(input: {
    userId: string;
    sessionId: string;
    role: string;
    approvalStatus: string;
    accountType: string;
  }): Promise<string> {
    return new SignJWT({
      sid: input.sessionId,
      email: "test@example.test",
      name: "Test User",
      role: input.role,
      accountType: input.accountType,
      approvalStatus: input.approvalStatus,
    })
      .setProtectedHeader({ alg: "RS256", kid: "caresync-test-key" })
      .setSubject(input.userId)
      .setIssuer(baseUrl)
      .setAudience(baseUrl)
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(privateKey);
  }

  async function createAuthUser(input: {
    role: "user" | "operator" | "admin";
    approvalStatus?: "pending" | "approved" | "rejected";
    accountType?: "patient" | "doctor";
    name?: string;
    email?: string;
  }): Promise<TestAuthUser> {
    const userId = new ObjectId();
    const sessionId = new ObjectId();
    const approvalStatus = input.approvalStatus ?? "approved";
    const accountType =
      input.accountType ?? (input.role === "operator" ? "doctor" : "patient");
    const email =
      input.email ?? `${input.role}-${userId.toHexString()}@example.test`;
    const name = input.name ?? `Test ${input.role}`;
    const now = new Date();

    await db.collection("user").insertOne({
      _id: userId,
      name,
      email,
      emailVerified: true,
      image: null,
      bio: null,
      phone: null,
      role: input.role,
      accountType,
      approvalStatus,
      createdAt: now,
      updatedAt: now,
    });
    await db.collection("session").insertOne({
      _id: sessionId,
      userId,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
      createdAt: now,
      updatedAt: now,
    });

    const token = await signToken({
      userId: userId.toHexString(),
      sessionId: sessionId.toHexString(),
      role: input.role,
      approvalStatus,
      accountType,
    });

    return { userId, sessionId, token };
  }

  return {
    mongo,
    db,
    dbName,
    baseUrl,
    signToken,
    createAuthUser,
    async close() {
      await disconnectDatabase();
      await new Promise<void>((resolve, reject) => {
        jwksServer.close((error) => (error ? reject(error) : resolve()));
      });
      await mongo.stop();
    },
  };
}
