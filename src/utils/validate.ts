import { ApiError } from "./ApiError.js";

interface SafeParseResult<T> {
  success: boolean;
  data?: T;
  error?: { issues: unknown };
}

/**
 * Validates untrusted input against a Zod schema and converts failures into a
 * consistent 400 ApiError response.
 */
export function parseWithSchema<T>(
  schema: { safeParse: (input: unknown) => SafeParseResult<T> },
  input: unknown,
  message: string,
): T {
  const result = schema.safeParse(input);
  if (!result.success || result.data === undefined) {
    throw new ApiError(400, message, { details: result.error?.issues });
  }
  return result.data;
}
