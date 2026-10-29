import { describe, expect, it } from "@effect/vitest";
import { briefPairsOf, citationPairsOf, normalizeEvidenceRefs, purgeWriteId } from "./refs.ts";

const REPLY = { kind: "chatMessage", id: "reply-1" } as const;

const POST = { kind: "conversation", id: "post-1" } as const;

const CHAT = { kind: "agentChat", id: "chat-1" } as const;

describe("purgeWriteId", () => {
  it("names one write per story and ref set whatever order the refs came in", () => {
    const first = purgeWriteId({ storyId: "story-1", refs: [REPLY, POST], restartKey: undefined });
    const again = purgeWriteId({
      storyId: "story-1",
      refs: [POST, REPLY, POST],
      restartKey: undefined,
    });

    expect(first).toBe(again);
    expect(first).toMatch(/^purge:story-1:[0-9a-f]{32}$/);
  });

  it("gives a restarted purge and another story their own write", () => {
    const first = purgeWriteId({ storyId: "story-1", refs: [REPLY], restartKey: undefined });

    expect(purgeWriteId({ storyId: "story-1", refs: [REPLY], restartKey: "r1" })).not.toBe(first);
    expect(purgeWriteId({ storyId: "story-2", refs: [REPLY], restartKey: undefined })).not.toBe(
      first,
    );
  });
});

describe("evidence ref vocabularies", () => {
  it("drops empty ids, dedupes and sorts", () => {
    expect(normalizeEvidenceRefs([REPLY, { kind: "call", id: "" }, POST, REPLY])).toStrictEqual([
      REPLY,
      POST,
    ]);
  });

  it("matches a deleted message under every kind stories cite it by", () => {
    expect(citationPairsOf([REPLY, POST, CHAT, { kind: "dmMessage", id: "dm-1" }])).toStrictEqual([
      { kind: "chatMessage", id: "reply-1" },
      { kind: "reply", id: "reply-1" },
      { kind: "message", id: "reply-1" },
      { kind: "conversation", id: "post-1" },
      { kind: "dmMessage", id: "dm-1" },
      { kind: "message", id: "dm-1" },
    ]);
  });

  it("matches a deleted coding session under its own kind and never in a brief", () => {
    const session = { kind: "codingSession", id: "session-1" } as const;

    expect(citationPairsOf([session])).toStrictEqual([{ kind: "codingSession", id: "session-1" }]);
    expect(briefPairsOf([session])).toStrictEqual([]);
  });

  it("matches brief sources only for the kinds a brief can cite", () => {
    expect(
      briefPairsOf([
        REPLY,
        POST,
        CHAT,
        { kind: "call", id: "call-1" },
        { kind: "decision", id: "d-1" },
      ]),
    ).toStrictEqual([
      { kind: "conversation", id: "post-1" },
      { kind: "agentChat", id: "chat-1" },
      { kind: "call", id: "call-1" },
      { kind: "decision", id: "d-1" },
    ]);
  });
});
