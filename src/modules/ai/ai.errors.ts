/**
 * Internal AI error categories. These are intentionally mapped to safe,
 * generic API errors so provider details, request content and secrets never
 * reach the client or logs.
 */
export class AiNotConfiguredError extends Error {
  constructor() {
    super("AI provider is not configured");
    this.name = "AiNotConfiguredError";
  }
}

export class AiTimeoutError extends Error {
  constructor() {
    super("AI provider timed out");
    this.name = "AiTimeoutError";
  }
}

export class AiUnavailableError extends Error {
  constructor() {
    super("AI provider is unavailable");
    this.name = "AiUnavailableError";
  }
}

export class AiInvalidResponseError extends Error {
  constructor() {
    super("AI provider returned an invalid response");
    this.name = "AiInvalidResponseError";
  }
}
