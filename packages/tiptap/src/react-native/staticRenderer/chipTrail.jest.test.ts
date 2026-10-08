/// <reference types="jest" />
import type { RenderableJSONContent } from "./types";
import { textAfterChip } from "./chipTrail";

const text = (value: string): RenderableJSONContent => ({ type: "text", text: value });

const chip: RenderableJSONContent = {
  type: "externalReference",
  attrs: { provider: "web", identifier: "https://example.com", url: "https://example.com" },
};

const paragraph = (...content: RenderableJSONContent[]): RenderableJSONContent => ({
  type: "paragraph",
  content,
});

describe("textAfterChip", () => {
  it("moves the punctuation that follows a chip onto the chip", () => {
    const after = text(", then more.");
    const parent = paragraph(text("See "), chip, after);

    expect(textAfterChip(after, parent)).toBe(" then more.");
  });

  it("keeps text that does not follow a chip", () => {
    const first = text(", leading comma");
    const parent = paragraph(first, chip);

    expect(textAfterChip(first, parent)).toBe(", leading comma");
  });

  it("keeps words that follow a chip", () => {
    const after = text(" and more");
    const parent = paragraph(chip, after);

    expect(textAfterChip(after, parent)).toBe(" and more");
  });
});
