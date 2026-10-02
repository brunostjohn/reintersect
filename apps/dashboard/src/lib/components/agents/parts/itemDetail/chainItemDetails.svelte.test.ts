import { flushSync } from "svelte";
import { describe, expect, it } from "vitest";
import { useChainItemDetails } from "./chainItemDetails.svelte";

const loading = { part: undefined, status: "loading", retry: () => undefined } as const;
const ready = { part: undefined, status: "ready", retry: () => undefined } as const;

describe("useChainItemDetails", () => {
  it("hands each member's detail to readers until it is forgotten", () => {
    const details = useChainItemDetails();
    const forget = details.register(3, loading);

    expect(details.detail(3)).toBe(loading);

    forget();

    expect(details.detail(3)).toBeUndefined();
  });

  it("keeps a newer registration when the one it replaced is forgotten", () => {
    const details = useChainItemDetails();
    const forgetFirst = details.register(3, loading);

    details.register(3, ready);
    forgetFirst();

    expect(details.detail(3)).toBe(ready);
  });

  it("notifies readers when a member registers", () => {
    const details = useChainItemDetails();
    const reads: Array<string | undefined> = [];
    const dispose = $effect.root(() => {
      $effect(() => {
        reads.push(details.detail(3)?.status);
      });
    });

    flushSync();
    details.register(3, ready);
    flushSync();

    expect(reads).toEqual([undefined, "ready"]);
    dispose();
  });
});
