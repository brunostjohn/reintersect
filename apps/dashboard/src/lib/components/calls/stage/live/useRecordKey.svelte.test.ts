import type { CallTranscriptLine } from "$lib/components/calls/types";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OnTheRecord } from "./onTheRecord.svelte";
import { useRecordKey } from "./useRecordKey.svelte";

const LINE: CallTranscriptLine = {
  id: "segment-0",
  seq: 0,
  participantIdentity: "member:grace",
  name: "Grace Hopper",
  startMs: 10_000,
  endMs: 12_000,
  text: "No launch before the audit.",
  final: true,
};

const cleanups = new Set<() => void>();

const makeKeys = () => {
  const onOpened = vi.fn();
  const holder: { record?: OnTheRecord } = {};
  const cleanup = $effect.root(() => {
    const record = new OnTheRecord({
      enabled: () => true,
      transcript: () => [LINE],
      target: () => ({
        callId: "call-1",
        postId: "post-1",
        timelineOriginMs: 1,
        actions: { postToConversation: () => Promise.resolve(true) },
      }),
      dropInChat: () => Promise.resolve(true),
      onOpened,
    });

    useRecordKey(record);
    holder.record = record;
  });

  cleanups.add(cleanup);
  flushSync();

  if (!holder.record) throw new Error("Expected a record");

  return { record: holder.record, onOpened };
};

const press = (init: KeyboardEventInit, target: EventTarget = window) => {
  target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  flushSync();
};

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  document.body.replaceChildren();
});

describe("useRecordKey", () => {
  it("toggles the card with Q and closes it with Escape", () => {
    const { record, onOpened } = makeKeys();

    press({ key: "q" });
    expect(record.open).toBe(true);
    expect(onOpened).toHaveBeenCalledWith("key");

    press({ key: "q" });
    expect(record.open).toBe(false);

    press({ key: "q" });
    press({ key: "Escape" });
    expect(record.open).toBe(false);
  });

  it("trims the end with Shift and the arrow keys", () => {
    const { record } = makeKeys();

    press({ key: "q" });
    press({ key: "ArrowLeft", shiftKey: true });
    press({ key: "ArrowLeft", shiftKey: true });
    expect(record.trim).toEqual({ start: 0, end: 2 });

    press({ key: "ArrowRight", shiftKey: true });
    press({ key: "ArrowLeft" });
    expect(record.trim).toEqual({ start: 0, end: 3 });
  });

  it("leaves Escape and arrows alone while someone types", () => {
    const { record } = makeKeys();
    const input = document.createElement("input");

    document.body.append(input);
    press({ key: "q" });
    press({ key: "Escape" }, input);
    press({ key: "ArrowLeft", shiftKey: true }, input);

    expect(record.open).toBe(true);
    expect(record.trim).toEqual({ start: 0, end: 4 });
  });
});
