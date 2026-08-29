import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { useIsTruncated } from "./useIsTruncated.svelte";

const nodeWith = (scrollWidth: number, clientWidth: number) => {
  const node = document.createElement("span");

  Object.defineProperty(node, "scrollWidth", { value: scrollWidth });
  Object.defineProperty(node, "clientWidth", { value: clientWidth });

  return node;
};

describe("useIsTruncated", () => {
  it("stays quiet while the text fits", () => {
    const truncation = useIsTruncated();

    const cleanup = $effect.root(() => {
      truncation.watch("short")(nodeWith(120, 220));
    });
    flushSync();

    expect(truncation.truncated).toBe(false);
    cleanup();
  });

  it("reports an overflowing box", () => {
    const truncation = useIsTruncated();

    const cleanup = $effect.root(() => {
      truncation.watch("a very long title")(nodeWith(480, 220));
    });
    flushSync();

    expect(truncation.truncated).toBe(true);
    cleanup();
  });
});
