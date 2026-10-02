import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { LiveSink } from "./types";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveChatState } from "./liveChatState.svelte";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

const message = (id: string, text: string) =>
  ({ id, role: "assistant", parts: [{ type: "text", text }] }) satisfies AgentUIMessage;

const createSink = () => ({ schedule: vi.fn(), flush: vi.fn() });

const track = (read: () => unknown) => {
  const counter = { runs: 0 };

  cleanups.push(
    $effect.root(() => {
      $effect(() => {
        read();
        counter.runs += 1;
      });
    }),
  );
  flushSync();

  return counter;
};

describe("LiveChatState", () => {
  it("schedules the current raw array after every push, replace, assignment, and pop", () => {
    const sink = createSink();
    const state = new LiveChatState({ messages: [], sink });
    const first = message("a1", "Hel");
    const next = message("a1", "Hello");
    const seed = [message("a2", "one"), message("a3", "two")];

    state.pushMessage(first);
    expect(state.messages[0]).toBe(first);
    expect(sink.schedule).toHaveBeenCalledTimes(1);
    expect(sink.schedule.mock.lastCall?.[0]).toBe(state.messages);
    expect(sink.schedule.mock.lastCall?.[1]).toBe(state);

    state.replaceMessage(0, next);
    expect(state.messages[0]).toBe(next);
    expect(sink.schedule).toHaveBeenCalledTimes(2);

    state.messages = seed;
    expect(state.messages[0]).toBe(seed[0]);
    expect(state.messages[1]).toBe(seed[1]);
    expect(sink.schedule).toHaveBeenCalledTimes(3);
    expect(sink.schedule.mock.lastCall?.[0]).toBe(state.messages);

    state.popMessage();
    expect(state.messages.map(({ id }) => id)).toEqual(["a2"]);
    expect(seed).toHaveLength(2);
    expect(sink.schedule).toHaveBeenCalledTimes(4);
    expect(sink.flush).not.toHaveBeenCalled();
  });

  it("keeps raw messages out of reactivity", () => {
    const seed = [message("a1", "Hel")];
    const state = new LiveChatState({ messages: seed, sink: createSink() });
    const reader = track(() => state.messages.length);

    state.pushMessage(message("a2", "lo"));
    state.replaceMessage(0, message("a1", "Hello"));
    flushSync();

    expect(reader.runs).toBe(1);
    expect(seed).toHaveLength(1);
  });

  it("flushes the last content before every status transition becomes observable", () => {
    const observed: string[] = [];
    const sink = {
      schedule: vi.fn<LiveSink["schedule"]>(),
      flush: vi.fn<LiveSink["flush"]>(() => {
        observed.push(`flush while ${state.status}`);
      }),
    };
    const state = new LiveChatState({ messages: [], sink });

    track(() => observed.push(state.status));

    for (const status of [
      "submitted",
      "streaming",
      "streaming",
      "ready",
      "submitted",
      "error",
    ] as const) {
      state.status = status;
      flushSync();
    }

    expect(observed).toEqual([
      "ready",
      "flush while ready",
      "submitted",
      "flush while submitted",
      "streaming",
      "flush while streaming",
      "ready",
      "flush while ready",
      "submitted",
      "flush while submitted",
      "error",
    ]);
    expect(sink.flush).toHaveBeenCalledTimes(5);
    expect(sink.flush.mock.lastCall?.[0]).toBe(state.messages);
    expect(sink.flush.mock.lastCall?.[1]).toBe(state);
  });

  it("exposes error as reactive state", () => {
    const state = new LiveChatState({ messages: [], sink: createSink() });
    const failure = new Error("offline");
    const reader = track(() => state.error);

    state.error = failure;
    flushSync();

    expect(state.error).toBe(failure);
    expect(reader.runs).toBe(2);
  });

  it("snapshots by deep clone", () => {
    const state = new LiveChatState({ messages: [], sink: createSink() });
    const original = message("a1", "Hello");
    const copy = state.snapshot(original);

    expect(copy).toEqual(original);
    expect(copy).not.toBe(original);
    expect(copy.parts).not.toBe(original.parts);
    expect(copy.parts[0]).not.toBe(original.parts[0]);
  });
});
