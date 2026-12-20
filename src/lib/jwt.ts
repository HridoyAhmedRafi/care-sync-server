import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";
import { env } from "../config/env.js";

// Production uses the public frontend origin so JWKS is fetched through the
// same-origin auth proxy; local development continues to use the local API.
const jwks = createRemoteJWKSet(new URL("/api/auth/jwks", env.BETTER_AUTH_URL));

export interface VerifiedTokenPayload extends JWTPayload {
  sub: string;
  sid?: string;
  role?: string;
  accountType?: string;
  approvalStatus?: string;
}

export async function verifyAccessToken(token: string): Promise<VerifiedTokenPayload> {
  const { payload } = await jwtVerify(token, jwks, {
    issuer: env.BETTER_AUTH_URL,
    audience: env.BETTER_AUTH_URL,
  });

  if (!payload.sub) {
    throw new Error("Token is missing a subject claim");
  }

  return payload as VerifiedTokenPayload;
}
