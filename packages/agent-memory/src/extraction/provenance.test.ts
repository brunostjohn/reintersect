import { describe, expect, it } from "vitest";
import { provenanceSourceFor } from "./provenance";

const CALL_ID = "call_7q2";
const POST_ID = "post_5m1";

describe("provenanceSourceFor", () => {
  it("maps a call segment identity onto a call source", () => {
    expect(
      provenanceSourceFor({
        identity: {
          handle: "s3",
          kind: "call",
          callId: CALL_ID,
          postId: POST_ID,
          transcriptVersion: 2,
          segment: { id: "seg_9", seq: 14, startMs: 83_000 },
          authorMemberId: "member_1",
        },
        role: "person",
      }),
    ).toStrictEqual({
      sourceKind: "call",
      callId: CALL_ID,
      postId: POST_ID,
      transcriptVersion: 2,
      segment: { id: "seg_9", seq: 14, startMs: 83_000 },
    });
  });

  it("splits an agent conversation message by the role that wrote it", () => {
    const identity = {
      handle: "s1",
      kind: "agentConversation",
      conversationId: "conversation_1",
      messageId: "message_1",
      eventId: "event_1",
      authorMemberId: null,
    } as const;

    expect(provenanceSourceFor({ identity, role: "person" })).toStrictEqual({
      sourceKind: "agentConversation",
      conversationId: "conversation_1",
      userMessageId: "message_1",
      assistantMessageId: undefined,
      eventId: "event_1",
    });
    expect(provenanceSourceFor({ identity, role: "agent" })).toStrictEqual({
      sourceKind: "agentConversation",
      conversationId: "conversation_1",
      userMessageId: undefined,
      assistantMessageId: "message_1",
      eventId: "event_1",
    });
  });
});
