import { spawn } from "node:child_process";
import { basename } from "node:path";
import { FfmpegError } from "./errors";

/** The binaries the video pipeline runs (`FFMPEG_PATH`, `FFPROBE_PATH`). */
export interface FfmpegPaths {
  ffmpeg: string;
  ffprobe: string;
}

/** Only the end of stderr is kept: enough to tell why a run failed. */
const STDERR_TAIL = 4_000;

export interface RunOptions {
  /** Kills the process (SIGKILL) and rejects with the signal's reason. */
  signal?: AbortSignal | undefined;
  /** Each complete line of stdout, as it arrives. */
  onLine?: ((line: string) => void) | undefined;
}

/**
 * Runs ffmpeg or ffprobe without a shell and resolves with its stdout.
 * Rejects with `FfmpegError` on a non-zero exit.
 */
export function run(command: string, args: string[], options: RunOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    options.signal?.throwIfAborted();
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let pending = "";
    let stderr = "";
    const abort = () => child.kill("SIGKILL");
    options.signal?.addEventListener("abort", abort, { once: true });

    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (!options.onLine) {
        stdout += chunk;
        return;
      }
      pending += chunk;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) options.onLine(line);
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL);
    });
    child.on("error", (error) => {
      options.signal?.removeEventListener("abort", abort);
      reject(error);
    });
    child.on("close", (code) => {
      options.signal?.removeEventListener("abort", abort);
      if (options.signal?.aborted) {
        const reason: unknown = options.signal.reason;
        reject(reason instanceof Error ? reason : new Error("Aborted", { cause: reason }));
      } else if (code === 0) {
        if (pending !== "") options.onLine?.(pending);
        resolve(stdout);
      } else {
        reject(new FfmpegError(basename(command), code, stderr));
      }
    });
  });
}

/**
 * Runs an ffmpeg command and reports the position reached, in seconds, from
 * its `-progress` output. `args` must not hold `-progress` itself.
 */
export async function runFfmpeg(
  ffmpeg: string,
  args: string[],
  options: { signal?: AbortSignal | undefined; onTime?: (seconds: number) => void } = {},
): Promise<void> {
  const { onTime } = options;
  await run(
    ffmpeg,
    ["-hide_banner", "-nostdin", "-v", "error", "-y", ...args, "-progress", "pipe:1", "-nostats"],
    {
      signal: options.signal,
      onLine: (line) => {
        // `out_time_us` is in microseconds (`out_time_ms` too, despite its name).
        const match = /^out_time_us=(\d+)$/.exec(line.trim());
        if (match && onTime) onTime(Number(match[1]) / 1e6);
      },
    },
  );
}
