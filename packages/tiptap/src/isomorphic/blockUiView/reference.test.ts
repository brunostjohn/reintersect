import { describe, expect, it } from "vitest";
import { referenceDisplay } from "./reference.ts";

describe("referenceDisplay", () => {
  it("shows a block only when the provider previews blocks and its data is ready", () => {
    expect(referenceDisplay({ requested: "block", hasBlockPreview: true, ready: true })).toBe(
      "block",
    );
    expect(referenceDisplay({ requested: "block", hasBlockPreview: true, ready: false })).toBe(
      "chip",
    );
    expect(referenceDisplay({ requested: "block", hasBlockPreview: false, ready: true })).toBe(
      "chip",
    );
  });

  it("keeps chips and links as requested", () => {
    expect(referenceDisplay({ requested: "link", hasBlockPreview: false, ready: false })).toBe(
      "link",
    );
    expect(referenceDisplay({ requested: "chip", hasBlockPreview: true, ready: true })).toBe(
      "chip",
    );
  });
});
