/** The original is not a video ffmpeg can read: retrying would fail the same way. */
export class UnreadableVideoError extends Error {
  constructor(cause: unknown) {
    super(`Unreadable video: ${cause instanceof Error ? cause.message : String(cause)}`, {
      cause,
    });
    this.name = "UnreadableVideoError";
  }
}

/** ffmpeg or ffprobe exited with an error. `stderr` holds its last lines. */
export class FfmpegError extends Error {
  constructor(
    readonly command: string,
    readonly exitCode: number | null,
    readonly stderr: string,
  ) {
    super(`${command} failed (exit ${String(exitCode)}): ${stderr.trim() || "no output"}`);
    this.name = "FfmpegError";
  }
}
