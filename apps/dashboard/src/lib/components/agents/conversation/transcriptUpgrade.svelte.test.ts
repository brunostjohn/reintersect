import type { RootEvent } from "./types";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasLegacyReply, useTranscriptUpgrade } from "./transcriptUpgrade.svelte";

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("@reintersect/zero-svelte", () => ({ useZero: () => ({ mutate }) }));

const reply = (id: string, schemaVersion: number): RootEvent => ({
  id: `${id}-event`,
  sortPath: id,
  assistantMessage: { id, persistedSteps: 0, persistedParts: 0, schemaVersion },
});

const mount = (initial: { events: readonly RootEvent[]; settled: boolean; id: string }) => {
  const state = $state({ ...initial });
  const dispose = $effect.root(() => {
    useTranscriptUpgrade({
      conversationId: () => state.id,
      rootEvents: () => state.events,
      settled: () => state.settled,
    });
  });

  flushSync();

  return { state, dispose };
};

afterEach(() => mutate.mockReset());

describe("hasLegacyReply", () => {
  it("spots a reply that was never converted to segment rows", () => {
    expect(hasLegacyReply([reply("new", 2), reply("old", 1)])).toBe(true);
    expect(hasLegacyReply([reply("new", 2)])).toBe(false);
  });
});

describe("useTranscriptUpgrade", () => {
  it("asks the server to upgrade a chat once its root events have settled", () => {
    const mounted = mount({ events: [reply("old", 1)], settled: false, id: "chat-1" });

    expect(mutate).not.toHaveBeenCalled();

    mounted.state.settled = true;
    flushSync();
    mounted.state.events = [reply("old", 1), reply("new", 2)];
    flushSync();

    expect(mutate).toHaveBeenCalledTimes(1);
    mounted.dispose();
  });

  it("leaves a chat with only converted replies alone", () => {
    const mounted = mount({ events: [reply("new", 2)], settled: true, id: "chat-2" });

    expect(mutate).not.toHaveBeenCalled();
    mounted.dispose();
  });
});
