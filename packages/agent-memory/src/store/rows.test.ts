import { describe, expect, it } from "vitest";
import { memoryProvenanceColumns } from "./rows";

const OBSERVED_AT = new Date("2026-09-26T10:00:00.000Z");

describe("memoryProvenanceColumns", () => {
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
      connectorResourceId: null,
      fileUploadId: "upl_7",
      sourceKind: "fileUpload",
      sourceKey: "fileUpload:upl_7:r3",
      authorMemberId: "mem_41",
      quote: null,
      observedAt: OBSERVED_AT,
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
});
