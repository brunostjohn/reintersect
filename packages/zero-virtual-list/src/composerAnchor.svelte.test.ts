import { describe, expect, test } from "vitest";
import { ComposerAnchor } from "./composerAnchor.svelte";

describe("ComposerAnchor", () => {
  test("holds the latest key and releases only when still the holder", () => {
    const anchor = new ComposerAnchor();
    expect(anchor.heldKey).toBeNull();

    const releaseFirst = anchor.hold("a");
    expect(anchor.heldKey).toBe("a");

    const releaseSecond = anchor.hold("b");
    releaseFirst();
    expect(anchor.heldKey).toBe("b");

    releaseSecond();
    expect(anchor.heldKey).toBeNull();
  });
});
