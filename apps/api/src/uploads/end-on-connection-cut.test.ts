import { describe, expect, it } from "vitest";
import { endOnConnectionCut } from "./upload-server";

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

describe("endOnConnectionCut", () => {
  it("passes a whole body through", async () => {
    const body = new Blob(["0123", "4567"]).stream();
    expect(await readAll(endOnConnectionCut(body))).toBe("01234567");
  });

  it("ends cleanly with what arrived when the connection is cut", async () => {
    let step = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        step += 1;
        if (step === 1) controller.enqueue(new TextEncoder().encode("0123"));
        else controller.error(new Error("aborted"));
      },
    });
    await expect(readAll(endOnConnectionCut(body))).resolves.toBe("0123");
  });
});
