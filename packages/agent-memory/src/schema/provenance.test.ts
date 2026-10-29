import { describe, expect, it } from "vitest";
import { type MemorySource, sourceKey } from "./provenance";

const CONVERSATION_ID = "conv_8xk2";
const POST_ID = "post_5m1";
const CALL_ID = "call_7q2";

const sources: ReadonlyArray<{ readonly source: MemorySource; readonly key: string }> = [
  {
    source: {
      sourceKind: "agentConversation",
      conversationId: CONVERSATION_ID,
      userMessageId: "umsg_1",
    },
    key: `agentConversation:${CONVERSATION_ID}:user:umsg_1`,
  },
  {
    source: {
      sourceKind: "agentConversation",
      conversationId: CONVERSATION_ID,
      assistantMessageId: "amsg_1",
    },
    key: `agentConversation:${CONVERSATION_ID}:assistant:amsg_1`,
  },
  {
    source: { sourceKind: "agentConversation", conversationId: CONVERSATION_ID, eventId: "evt_1" },
    key: `agentConversation:${CONVERSATION_ID}:event:evt_1`,
  },
  {
    source: { sourceKind: "agentConversation", conversationId: CONVERSATION_ID },
    key: `agentConversation:${CONVERSATION_ID}:conversation`,
  },
  {
    source: {
      sourceKind: "codingCommand",
      conversationId: CONVERSATION_ID,
      codingCommandId: "cmd_9",
    },
    key: "codingCommand:cmd_9",
  },
  { source: { sourceKind: "post", postId: POST_ID }, key: `post:${POST_ID}` },
  { source: { sourceKind: "reply", postId: POST_ID, replyId: "reply_3" }, key: "reply:reply_3" },
  {
    source: { sourceKind: "decision", postId: POST_ID, decisionId: "dec_4" },
    key: "decision:dec_4",
  },
  {
    source: {
      sourceKind: "call",
      callId: CALL_ID,
      postId: POST_ID,
      transcriptVersion: 2,
      segment: { id: "seg_9", seq: 14, startMs: 83_000 },
    },
    key: `call:${CALL_ID}:v2:s14`,
  },
  {
    source: {
      sourceKind: "call",
      callId: CALL_ID,
      postId: POST_ID,
      transcriptVersion: 2,
      segment: null,
    },
    key: `call:${CALL_ID}:v2`,
  },
  {
    source: {
      sourceKind: "manual",
      conversationId: CONVERSATION_ID,
      memberId: "mem_41",
      nonce: "01K4ZP7QW2N8C6V0R3XJ5M9TQD",
    },
    key: "manual:mem_41:01K4ZP7QW2N8C6V0R3XJ5M9TQD",
  },
  {
    source: {
      sourceKind: "connector",
      externalRef: "github:pr:reintersect/reintersect#12",
      eventId: "merged",
      externalUrl: "https://github.com/reintersect/reintersect/pull/12",
    },
    key: "connector:github:pr:reintersect/reintersect#12:merged",
  },
  {
    source: { sourceKind: "fileUpload", fileUploadId: "upl_7", revision: 2, postId: POST_ID },
    key: "fileUpload:upl_7:r2",
  },
  {
    source: { sourceKind: "directMessage", memberChatMessageId: "dm_31" },
    key: "directMessage:dm_31",
  },
  {
    source: {
      sourceKind: "storyEdit",
      storyId: "story_2",
      storySteerId: "edit:story_2-b1-1761296410000",
      passageUrl: "https://app.example.com/stories/story_2#block-b1",
    },
    key: "storyEdit:edit:story_2-b1-1761296410000",
  },
  {
    source: {
      sourceKind: "storyEdit",
      storyId: "story_2",
      storySteerId: "steer_7",
      factKey: "4f1c9a2b7d3e8f60",
    },
    key: "storyEdit:steer_7:4f1c9a2b7d3e8f60",
  },
];

describe("sourceKey", () => {
  it.each(sources)("keys the $source.sourceKind source", ({ source, key }) => {
    expect(sourceKey(source)).toBe(key);
  });

  it("stays stable across calls", () => {
    for (const { source } of sources) {
      expect(sourceKey(source)).toBe(sourceKey(source));
    }
  });

  it("gives every source shape a distinct key", () => {
    const keys = sources.map(({ source }) => sourceKey(source));

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("keys a call segment by transcript version so a re-transcription never collides", () => {
    const segment = { id: "seg_9", seq: 14, startMs: 83_000 };
    const call = { sourceKind: "call", callId: CALL_ID, postId: POST_ID, segment } as const;

    expect(sourceKey({ ...call, transcriptVersion: 3 })).not.toBe(
      sourceKey({ ...call, transcriptVersion: 2 }),
    );
  });

  it("prefers the user message anchor over the assistant and event anchors", () => {
    expect(
      sourceKey({
        sourceKind: "agentConversation",
        conversationId: CONVERSATION_ID,
        userMessageId: "umsg_1",
        assistantMessageId: "amsg_1",
        eventId: "evt_1",
      }),
    ).toBe(`agentConversation:${CONVERSATION_ID}:user:umsg_1`);
  });
});
