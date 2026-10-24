import { describe, expect, it } from "@effect/vitest";
import { assetText, assetTextField } from "./assetText";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("assetText", () => {
  it("names embedded images, files and videos without their asset ids or the words", () => {
    expect(
      assetText({
        content: {
          type: "doc",
          content: [
            paragraph("Here is the launch kit"),
            { type: "image", attrs: { id: "asset-image", title: "hero.png" } },
            {
              type: "file",
              attrs: { id: "asset-file", title: "plan.pdf", type: "application/pdf", size: 2048 },
            },
            { type: "video", attrs: { id: "asset-video", title: "demo.mp4", durationMs: 42_000 } },
          ],
        },
      }),
    ).toBe(
      [
        '[image "hero.png"]',
        '[file "plan.pdf" (application/pdf, 2.0 KB)]',
        '[video "demo.mp4" (0:42)]',
      ].join("\n"),
    );
  });

  it("names tray uploads with their type once, after the embedded ones", () => {
    expect(
      assetText({
        content: {
          type: "doc",
          content: [
            paragraph("Notes attached"),
            { type: "image", attrs: { id: "embedded", title: "inline.png" } },
          ],
        },
        attachments: [
          { id: "embedded", fileName: "inline.png", mimeType: "image/png" },
          { id: "tray-file", fileName: "budget.xlsx", mimeType: "application/vnd.ms-excel" },
          { id: "tray-image", fileName: "receipt.jpg", mimeType: "image/jpeg" },
        ],
      }),
    ).toBe(
      [
        '[image "inline.png"]',
        '[file "budget.xlsx" (application/vnd.ms-excel)]',
        '[image "receipt.jpg"]',
      ].join("\n"),
    );
  });

  it("is empty for a message without files", () => {
    expect(assetText({ content: { type: "doc", content: [paragraph("Ship it")] } })).toBe("");
  });
});

describe("assetTextField", () => {
  it("adds the field only when there is something to match", () => {
    expect(assetTextField('[image "hero.png"]')).toEqual({ assetText: '[image "hero.png"]' });
    expect(assetTextField("")).toEqual({});
  });
});
