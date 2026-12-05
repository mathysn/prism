import type { ProcessingSummary } from "@prism/shared";
import { describe, expect, it } from "vitest";
import { processingButtonLabel, stageLabel } from "./processing-format";

const empty: ProcessingSummary = {
  pendingCount: 0,
  processingCount: 0,
  errorCount: 0,
  active: [],
  errors: [],
};

describe("stageLabel", () => {
  it("names the rendition a video is on, its poster before that, a photo's previews", () => {
    expect(stageLabel("video", { percent: 40, current: "hls_1080p", playable: true })).toBe(
      "HLS 1080p",
    );
    expect(stageLabel("video", { percent: 0, current: null, playable: false })).toBe("aperçu");
    expect(stageLabel("video", null)).toBe("aperçu");
    expect(stageLabel("photo", { percent: 20, current: null, playable: false })).toBe("aperçus");
  });
});

describe("processingButtonLabel", () => {
  it("says what runs and what failed", () => {
    expect(processingButtonLabel(undefined)).toBe("Traitements");
    expect(processingButtonLabel(empty)).toBe("Traitements");
    expect(processingButtonLabel({ ...empty, pendingCount: 2, processingCount: 1 })).toBe(
      "Traitements : 3 en cours",
    );
    expect(processingButtonLabel({ ...empty, processingCount: 1, errorCount: 2 })).toBe(
      "Traitements : 1 en cours, 2 échecs",
    );
    expect(processingButtonLabel({ ...empty, errorCount: 1 })).toBe("Traitements : 1 échec");
  });
});
