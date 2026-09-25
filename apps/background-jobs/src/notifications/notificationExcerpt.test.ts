import { describe, expect, it } from "vitest";
import { notificationExcerpt } from "#notifications/notificationExcerpt";

describe("notificationExcerpt", () => {
  it("collapses whitespace and keeps text within the limit", () => {
    expect(notificationExcerpt("  Build\n\n failed \t on main  ", 40)).toBe("Build failed on main");
  });

  it("cuts at the last word boundary and appends an ellipsis within the limit", () => {
    const text = "Retry passed after the flaky integration suite recovered";
    const excerpt = notificationExcerpt(text, 20);

    expect(excerpt).toBe("Retry passed after…");
    expect(excerpt.length).toBeLessThanOrEqual(20);
  });

  it("cuts mid-word when the text has no boundary before the limit", () => {
    expect(notificationExcerpt("abcdefghijklmnopqrstuvwxyz", 10)).toBe("abcdefghi…");
  });
});
