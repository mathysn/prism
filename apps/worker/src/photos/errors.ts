/** The original cannot be decoded: retrying would fail the same way. */
export class UnreadablePhotoError extends Error {
  constructor(cause: unknown) {
    super(`Unreadable photo: ${cause instanceof Error ? cause.message : String(cause)}`, {
      cause,
    });
    this.name = "UnreadablePhotoError";
  }
}
