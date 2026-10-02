import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { RETAINED_PARTS_LIMIT, retainedPart, retainPart } from "./retainedParts.svelte";

const textPart = (text: string) => ({ type: "text", text }) satisfies TranscriptPart;

const retainMany = (prefix: string, count: number) => {
  for (const index of Array.from({ length: count }, (_, at) => at)) {
    retainPart(`${prefix}:${index}`, textPart(`${prefix} ${index}`));
  }
};

describe("retainedParts", () => {
  it("evicts the least recently retained item past the limit", () => {
    const first = textPart("first");

    retainPart("evicted:first", first);
    expect(retainedPart("evicted:first")).toBe(first);

    retainMany("evicted-fill", RETAINED_PARTS_LIMIT);
    expect(retainedPart("evicted:first")).toBeUndefined();
    expect(retainedPart("evicted-fill:0")).toEqual(textPart("evicted-fill 0"));
    expect(retainedPart(`evicted-fill:${RETAINED_PARTS_LIMIT - 1}`)).toBeDefined();
  });

  it("refreshes an item when it is retained again", () => {
    const refreshed = textPart("refreshed");

    retainPart("refresh:item", textPart("original"));
    retainMany("refresh-fill", RETAINED_PARTS_LIMIT - 1);
    retainPart("refresh:item", refreshed);
    retainPart("refresh:newest", textPart("newest"));

    expect(retainedPart("refresh:item")).toBe(refreshed);
    expect(retainedPart("refresh-fill:0")).toBeUndefined();
    expect(retainedPart("refresh-fill:1")).toBeDefined();
  });

  it("notifies readers when an item is retained", () => {
    const part = textPart("handover");
    const reads: Array<TranscriptPart | undefined> = [];
    const dispose = $effect.root(() => {
      $effect(() => {
        reads.push(retainedPart("reactive:item"));
      });
    });

    flushSync();
    retainPart("reactive:item", part);
    flushSync();
    expect(reads).toEqual([undefined, part]);
    dispose();
  });

  it("does not subscribe a retaining effect to the cache", () => {
    const run = vi.fn();
    const dispose = $effect.root(() => {
      $effect(() => {
        run();
        retainPart("retaining:item", textPart("retaining"));
      });
    });

    flushSync();
    retainPart("retaining:other", textPart("other"));
    flushSync();
    expect(run).toHaveBeenCalledTimes(1);
    dispose();
  });
});
