import { describe, expect, it } from "vitest";
import { provenanceMarksEquivalence } from "./provenance";

describe("provenanceMarksEquivalence", () => {
  it("ignores object key insertion order", () => {
    expect(
      provenanceMarksEquivalence(
        [
          {
            type: "provenance",
            attrs: { sources: [{ kind: "post", ref: "post-1", quote: "Source" }] },
          },
        ],
        [
          {
            attrs: { sources: [{ quote: "Source", ref: "post-1", kind: "post" }] },
            type: "provenance",
          },
        ],
      ),
    ).toBe(true);
  });
});
