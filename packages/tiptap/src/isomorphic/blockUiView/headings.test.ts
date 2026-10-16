import { describe, expect, it } from "vitest";
import { BLOCK_UI_HEADING_BASE, headingLevels } from "./headings.ts";

describe("headingLevels", () => {
  it("nests sections under the header and prose under sections", () => {
    const levels = headingLevels();

    expect(levels.header).toBe(BLOCK_UI_HEADING_BASE);
    expect(levels.section).toBe(4);
    expect([levels.prose(1), levels.prose(2), levels.prose(3)]).toStrictEqual([5, 6, 6]);
  });

  it("follows the host's base level", () => {
    const levels = headingLevels(2);

    expect([levels.header, levels.section, levels.prose(1), levels.prose(3)]).toStrictEqual([
      2, 3, 4, 6,
    ]);
  });
});
