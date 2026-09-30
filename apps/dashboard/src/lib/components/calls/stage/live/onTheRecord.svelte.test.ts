import type { JSONContent } from "@tiptap/core";
import type { CallTranscriptLine } from "$lib/components/calls/types";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnTheRecord, RECORD_POSTED_CLOSE_MS, type RecordTarget } from "./onTheRecord.svelte";

const said = (seq: number, text: string): CallTranscriptLine => ({
  id: `segment-${seq}`,
  seq,
  participantIdentity: seq < 2 ? "member:grace" : "member:alan",
  name: seq < 2 ? "Grace Hopper" : "Alan Turing",
  startMs: 10_000 + seq * 2000,
  endMs: 11_500 + seq * 2000,
  text,
  final: true,
});

const TRANSCRIPT = [
  said(0, "So we agree:"),
  said(1, "no launch before the audit."),
  said(2, "I'll book the auditors."),
];

interface Deferred {
  readonly promise: Promise<boolean>;
  readonly resolve: (posted: boolean) => void;
}

const deferred = (): Deferred => {
  const holder: { resolve?: (posted: boolean) => void } = {};
  const promise = new Promise<boolean>((resolve) => {
    holder.resolve = resolve;
  });

  return { promise, resolve: (posted) => holder.resolve?.(posted) };
};

type ChatAnswer = "confirmed" | "refused" | "offline";

const cleanups = new Set<() => void>();

const makeRecord = (transcript: readonly CallTranscriptLine[] = TRANSCRIPT) => {
  const state = $state<{ enabled: boolean; hasTarget: boolean; chat: ChatAnswer }>({
    enabled: true,
    hasTarget: true,
    chat: "confirmed",
  });
  const posts: JSONContent[] = [];
  const chats: JSONContent[] = [];
  const pending: Deferred[] = [];
  const onOpened = vi.fn();
  const target: RecordTarget = {
    callId: "call-1",
    postId: "post-1",
    timelineOriginMs: 1_000_000,
    actions: {
      postToConversation: (node) => {
        const next = deferred();

        posts.push(node);
        pending.push(next);

        return next.promise;
      },
    },
  };
  const holder: { record?: OnTheRecord } = {};
  const cleanup = $effect.root(() => {
    holder.record = new OnTheRecord({
      enabled: () => state.enabled,
      transcript: () => transcript,
      target: () => (state.hasTarget ? target : null),
      dropInChat: (body) => {
        chats.push(body);

        return state.chat === "offline"
          ? Promise.reject(new Error("offline"))
          : Promise.resolve(state.chat === "confirmed");
      },
      onOpened,
    });
  });

  cleanups.add(cleanup);

  if (!holder.record) throw new Error("Expected a record");

  return { record: holder.record, state, posts, chats, pending, onOpened };
};

const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  cleanups.clear();
  vi.useRealTimers();
});

describe("OnTheRecord", () => {
  it("toggles open with a frozen draft and reports how it opened", () => {
    const { record, onOpened } = makeRecord();

    record.toggle("key");

    expect(record.open).toBe(true);
    expect(record.draft.turns.map(({ name }) => name)).toEqual(["Grace Hopper", "Alan Turing"]);
    expect(record.trim).toEqual({ start: 0, end: 11 });
    expect(record.startMs).toBe(10_000);
    expect(onOpened).toHaveBeenCalledWith("key");

    record.toggle("key");

    expect(record.open).toBe(false);
    expect(onOpened).toHaveBeenCalledTimes(1);
  });

  it("opens empty when nothing final was said and offers nothing to post", async () => {
    const { record, posts } = makeRecord([]);

    record.show("menu");
    await record.post("conversation");

    expect(record.open).toBe(true);
    expect(record.empty).toBe(true);
    expect(record.phase).toBe("idle");
    expect(posts).toEqual([]);
  });

  it("does not open without the flag or a quote target", () => {
    const { record, state, onOpened } = makeRecord();

    state.enabled = false;
    record.show("key");
    expect(record.open).toBe(false);

    state.enabled = true;
    state.hasTarget = false;
    record.show("menu");
    expect(record.open).toBe(false);
    expect(record.available).toBe(false);
    expect(onOpened).not.toHaveBeenCalled();
  });

  it("trims from either end and posts only what is kept", async () => {
    const { record, posts, pending } = makeRecord();

    record.show("key");
    record.step("start", 3);
    record.trimTo("end", 7);

    expect(record.trimmed).toBe(true);
    expect(record.startMs).toBe(12_000);

    const posting = record.post("conversation");

    expect(record.phase).toBe("posting");
    expect(record.locked).toBe(true);
    expect(posts[0]?.attrs?.source).toMatchObject({ fromSeq: 1, toSeq: 1, startMs: 12_000 });

    record.step("start", 1);
    expect(record.trim).toEqual({ start: 3, end: 7 });

    pending[0]?.resolve(true);
    await posting;

    expect(record.phase).toBe("posted");
    expect(record.destination).toBe("conversation");

    vi.advanceTimersByTime(RECORD_POSTED_CLOSE_MS);
    expect(record.open).toBe(false);
  });

  it("shows a failure, lets the person retry, and clears it on a new trim", async () => {
    const { record, posts, pending } = makeRecord();

    record.show("key");

    const first = record.post("conversation");

    pending[0]?.resolve(false);
    await first;
    expect(record.phase).toBe("failed");
    expect(record.open).toBe(true);

    record.step("end", -1);
    expect(record.phase).toBe("idle");

    const retry = record.post("conversation");

    pending[1]?.resolve(true);
    await retry;
    expect(posts).toHaveLength(2);
    expect(record.phase).toBe("posted");
  });

  it("drops the quote in chat as a document", async () => {
    const { record, chats } = makeRecord();

    record.show("menu");
    await record.post("chat");

    expect(chats[0]).toMatchObject({
      type: "doc",
      content: [{ attrs: { source: { kind: "call" } } }],
    });
    expect(record.phase).toBe("posted");
    expect(record.destination).toBe("chat");
  });

  it.each<ChatAnswer>(["refused", "offline"])(
    "shows the failure when the chat does not confirm the quote (%s)",
    async (answer) => {
      const { record, state, chats } = makeRecord();

      state.chat = answer;
      record.show("menu");
      await record.post("chat");

      expect(chats).toHaveLength(1);
      expect(record.phase).toBe("failed");
      expect(record.open).toBe(true);
    },
  );

  it("stays open while posting, whatever asks it to close", async () => {
    const { record, pending } = makeRecord();

    record.show("key");

    const posting = record.post("conversation");

    record.close();
    record.toggle("key");

    expect(record.open).toBe(true);
    expect(record.phase).toBe("posting");

    pending[0]?.resolve(false);
    await posting;
    await settle();

    expect(record.phase).toBe("failed");
    expect(record.open).toBe(true);
  });
});
