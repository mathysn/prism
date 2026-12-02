import type { ApiErrorBody, ApiErrorCode } from "@prism/shared";
import type { ContentfulStatusCode } from "hono/utils/http-status";

/** An expected failure, turned into `{ error, message }` by the app's error handler. */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ApiErrorCode;

  constructor(status: ContentfulStatusCode, code: ApiErrorCode, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }

  get body(): ApiErrorBody {
    return { error: this.code, message: this.message };
  }

  static unauthorized(): ApiError {
    return new ApiError(401, "unauthorized", "Connecte-toi pour continuer.");
  }

  /** Invalid input: the message says what to fix. */
  static badRequest(message: string): ApiError {
    return new ApiError(400, "bad_request", message);
  }

  /** The change clashes with existing data (a name already taken). */
  static conflict(message: string): ApiError {
    return new ApiError(409, "conflict", message);
  }

  /** Also used for resources of another user, so their existence never leaks. */
  static notFound(message: string): ApiError {
    return new ApiError(404, "not_found", message);
  }
}
