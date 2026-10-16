import { describe, expect, it } from "vitest";
import { controlVisibleIn } from "./controlVisibility.ts";
import { node } from "./storyTree.ts";

const action = node("uiButton", {
  buttonType: "action",
  label: "Approve",
  action: { ref: "a1" },
});
const link = node("uiButton", { buttonType: "link", label: "Open", href: "https://example.com/" });
const copy = node("uiButton", { buttonType: "copy", label: "Copy ID", copy: "inc_4812" });
const linkMenu = node("uiMenu", { label: "More" }, [
  node("uiMenuItem", { itemType: "link", label: "Docs", href: "https://example.com/docs" }),
]);

describe("controlVisibleIn", () => {
  it("keeps only links and copies in static mode", () => {
    const visible = controlVisibleIn({ kind: "static" });

    expect(visible(action)).toBe(false);
    expect(visible(link)).toBe(true);
    expect(visible(copy)).toBe(true);
    expect(visible(linkMenu)).toBe(true);
  });

  it("keeps every control when the viewer can act or sees why they can't", () => {
    expect(controlVisibleIn({ kind: "interactive" })(action)).toBe(true);
    expect(controlVisibleIn({ kind: "cannot-act", reason: "Admins only." })(action)).toBe(true);
  });
});
