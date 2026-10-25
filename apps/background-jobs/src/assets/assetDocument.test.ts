import { describe, expect, it } from "@effect/vitest";
import { buildAssetDocument } from "./assetDocument";

const LOCATION = { orgId: "org-1", postId: "post-1", source: "post", teamId: "team-1" } as const;

const upload = (fileName: string) => ({
  createdAt: new Date("2026-10-25T05:40:00.000Z"),
  fileName,
  fileSize: 2048,
  id: "file-1",
  memberId: "member-1",
  mimeType: "image/png",
});

const derived = (embeddingText: string) => ({
  caption: "",
  embeddingText,
  extractedText: "",
  ocrText: "",
});

describe("buildAssetDocument", () => {
  it("keeps the derived embedding text", () => {
    const document = buildAssetDocument({
      location: LOCATION,
      text: derived("chart.png. A bar chart of weekly signups."),
      thumbnailUrl: undefined,
      upload: upload("chart.png"),
    });

    expect(document.embeddingText).toBe("chart.png. A bar chart of weekly signups.");
  });

  it("embeds the file name until the upload is derived", () => {
    const document = buildAssetDocument({
      location: LOCATION,
      text: null,
      thumbnailUrl: undefined,
      upload: upload("chart.png"),
    });

    expect(document.embeddingText).toBe("chart.png");
  });

  it("embeds the asset kind when neither the derived text nor the file name has text", () => {
    const document = buildAssetDocument({
      location: LOCATION,
      text: derived("  "),
      thumbnailUrl: undefined,
      upload: upload(" "),
    });

    expect(document.embeddingText).toBe(document.kind);
    expect(document.embeddingText.trim()).not.toBe("");
  });
});
