import { describe, expect, it } from "vitest";
import { LABEL_POLICIES, labelPolicy } from "./labels.ts";

describe("labelPolicy", () => {
  it("clamps short labels at two lines behind a tooltip", () => {
    for (const role of [
      "title",
      "chip",
      "action",
      "tab",
      "option",
      "field",
      "column",
      "meta",
    ] as const) {
      expect(labelPolicy({ role })).toStrictEqual({ lines: 2, reveal: "tooltip" });
    }
  });

  it("clamps long text behind Show more", () => {
    expect(labelPolicy({ role: "description" })).toStrictEqual({ lines: 3, reveal: "showMore" });
    expect(labelPolicy({ role: "quote" })).toStrictEqual({ lines: 6, reveal: "showMore" });
    expect(labelPolicy({ role: "prose" })).toStrictEqual({ lines: 12, reveal: "showMore" });
  });

  it("clamps body text only at its max lines", () => {
    expect(labelPolicy({ role: "body", maxLines: 2 })).toStrictEqual({
      lines: 2,
      reveal: "showMore",
    });
    expect(labelPolicy({ role: "body" }).lines).toBe(Number.POSITIVE_INFINITY);
    expect(labelPolicy({ role: "chip", maxLines: 1 })).toBe(LABEL_POLICIES.chip);
  });
});
