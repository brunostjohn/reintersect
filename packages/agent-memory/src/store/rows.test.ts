import { describe, expect, it } from "vitest";
import { CALL_NOTE_TAG, memoryProvenanceColumns, memoryTag } from "./rows";

const OBSERVED_AT = new Date("2026-09-22T14:01:23.000Z");

describe("memoryProvenanceColumns", () => {
  it("records a call citation with its conversation, version and cited segment", () => {
    expect(
      memoryProvenanceColumns({
        source: {
          sourceKind: "call",
          callId: "call_1",
          postId: "post_1",
          transcriptVersion: 2,
          segment: { id: "segment_14", seq: 14, startMs: 83_000 },
        },
        authorMemberId: "member_1",
        observedAt: OBSERVED_AT,
        quote: "I'll send the partner brief by tomorrow.",
      }),
    ).toMatchObject({
      sourceKind: "call",
      sourceKey: "call:call_1:v2:s14",
      postId: "post_1",
      callId: "call_1",
      callTranscriptVersion: 2,
      callSegmentSeq: 14,
      callSegmentStartMs: 83_000,
      conversationId: null,
      quote: "I'll send the partner brief by tomorrow.",
    });
  });

  it("leaves the segment columns empty for a whole-call citation", () => {
    expect(
      memoryProvenanceColumns({
        source: {
          sourceKind: "call",
          callId: "call_1",
          postId: "post_1",
          transcriptVersion: 2,
          segment: null,
        },
        authorMemberId: null,
        observedAt: OBSERVED_AT,
        quote: null,
      }),
    ).toMatchObject({ callTranscriptVersion: 2, callSegmentSeq: null, callSegmentStartMs: null });
  });

  it("keeps the call columns empty for every other source", () => {
    expect(
      memoryProvenanceColumns({
        source: { sourceKind: "post", postId: "post_1" },
        authorMemberId: null,
        observedAt: OBSERVED_AT,
        quote: null,
      }),
    ).toMatchObject({
      callId: null,
      callTranscriptVersion: null,
      callSegmentSeq: null,
      callSegmentStartMs: null,
    });
  });

  it("writes a document source with the reply that carries it", () => {
    expect(
      memoryProvenanceColumns({
        source: {
          sourceKind: "fileUpload",
          fileUploadId: "upl_7",
          revision: 3,
          postId: "post_5m1",
          replyId: "reply_3",
        },
        authorMemberId: "mem_41",
        observedAt: OBSERVED_AT,
        quote: null,
      }),
    ).toEqual({
      conversationId: null,
      userMessageId: null,
      assistantMessageId: null,
      eventId: null,
      codingCommandId: null,
      codingSessionId: null,
      postId: "post_5m1",
      replyId: "reply_3",
      decisionId: null,
      externalRef: null,
      externalUrl: null,
      externalTitle: null,
      connectorResourceId: null,
      fileUploadId: "upl_7",
      memberChatMessageId: null,
      appInstallId: null,
      storyId: null,
      storySteerId: null,
      callId: null,
      callTranscriptVersion: null,
      callSegmentSeq: null,
      callSegmentStartMs: null,
      sourceKind: "fileUpload",
      sourceKey: "fileUpload:upl_7:r3",
      authorMemberId: "mem_41",
      quote: null,
      observedAt: OBSERVED_AT,
    });
  });

  it("writes a direct message source with only its message column", () => {
    expect(
      memoryProvenanceColumns({
        source: { sourceKind: "directMessage", memberChatMessageId: "dm_9" },
        authorMemberId: "mem_41",
        observedAt: OBSERVED_AT,
        quote: null,
      }),
    ).toMatchObject({
      memberChatMessageId: "dm_9",
      postId: null,
      replyId: null,
      conversationId: null,
      sourceKind: "directMessage",
      sourceKey: "directMessage:dm_9",
    });
  });

  it("writes a document source carried by an agent conversation", () => {
    const columns = memoryProvenanceColumns({
      source: {
        sourceKind: "fileUpload",
        fileUploadId: "upl_8",
        revision: 1,
        conversationId: "conv_8xk2",
      },
      authorMemberId: null,
      observedAt: OBSERVED_AT,
      quote: "Page 4",
    });

    expect(columns).toMatchObject({
      conversationId: "conv_8xk2",
      postId: null,
      replyId: null,
      fileUploadId: "upl_8",
    });
  });

  it("leaves the document column empty for other sources", () => {
    const columns = memoryProvenanceColumns({
      source: { sourceKind: "post", postId: "post_5m1" },
      authorMemberId: null,
      observedAt: OBSERVED_AT,
      quote: null,
    });

    expect(columns.fileUploadId).toBeNull();
  });

  it("writes an app source with its install, page and title", () => {
    expect(
      memoryProvenanceColumns({
        source: {
          sourceKind: "app",
          appInstallId: "install_9",
          nonce: "nonce_1",
          externalUrl: "https://tracker.example.com/tickets/42",
          externalTitle: "Ticket 42",
        },
        authorMemberId: null,
        observedAt: OBSERVED_AT,
        quote: null,
      }),
    ).toMatchObject({
      sourceKind: "app",
      sourceKey: "app:install_9:nonce_1",
      appInstallId: "install_9",
      externalUrl: "https://tracker.example.com/tickets/42",
      externalTitle: "Ticket 42",
      externalRef: null,
      conversationId: null,
      postId: null,
    });
  });

  it("leaves the app columns empty for other sources", () => {
    const columns = memoryProvenanceColumns({
      source: { sourceKind: "post", postId: "post_5m1" },
      authorMemberId: null,
      observedAt: OBSERVED_AT,
      quote: null,
    });

    expect(columns).toMatchObject({ appInstallId: null, externalTitle: null });
  });

  it("writes a story edit with its story, steer and passage link and no message columns", () => {
    expect(
      memoryProvenanceColumns({
        source: {
          sourceKind: "storyEdit",
          storyId: "story_2",
          storySteerId: "edit:story_2-b1-1",
          passageUrl: "https://app.example.com/stories/story_2#block-b1",
        },
        authorMemberId: "mem_41",
        observedAt: OBSERVED_AT,
        quote: null,
      }),
    ).toMatchObject({
      sourceKind: "storyEdit",
      sourceKey: "storyEdit:edit:story_2-b1-1",
      storyId: "story_2",
      storySteerId: "edit:story_2-b1-1",
      externalUrl: "https://app.example.com/stories/story_2#block-b1",
      authorMemberId: "mem_41",
      conversationId: null,
      postId: null,
      replyId: null,
      memberChatMessageId: null,
      callId: null,
      decisionId: null,
      appInstallId: null,
    });
  });

  it("leaves the story columns empty for other sources", () => {
    const columns = memoryProvenanceColumns({
      source: { sourceKind: "post", postId: "post_5m1" },
      authorMemberId: null,
      observedAt: OBSERVED_AT,
      quote: null,
    });

    expect(columns).toMatchObject({ storyId: null, storySteerId: null });
  });
});

describe("memoryTag", () => {
  it("keeps the tags a row may carry and drops anything else", () => {
    expect(memoryTag("answer_style")).toBe("answer_style");
    expect(memoryTag(CALL_NOTE_TAG)).toBe("call_note");
    expect(memoryTag("counterpart_promise")).toBe("counterpart_promise");
    expect(memoryTag("counterpart_fact")).toBe("counterpart_fact");
    expect(memoryTag("told_counterpart")).toBe("told_counterpart");
    expect(memoryTag("something_else")).toBeNull();
    expect(memoryTag(null)).toBeNull();
  });
});
