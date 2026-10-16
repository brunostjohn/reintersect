import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import { PublicDecisionPayloadSchema, PublicPostPayloadSchema } from "./publicLink";

const SHARER = {
  id: "cmao46f7y0000slj3wzgzqbb2",
  name: "Bruno St John",
  avatarUrl: null,
  kind: "member",
  workspaceName: "Reintersect",
  peerKind: null,
};

const RESOURCES_BEFORE_INTEGRATION_BLOCKS = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
};

const CITED_REPLY_TEXT =
  "With the queue we can retry a failed batch without starting the whole import again.";

const CITED_TEXT = "retry a failed batch without starting the whole import again";

const DECISION_SUMMARY =
  "Imports over a gigabyte move onto the queue, and support gets a progress note.";

const textDocument = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface StoredReplyOptions {
  readonly index: number;
  readonly text: string;
}

const storedReply = ({ index, text }: StoredReplyOptions) => ({
  kind: "reply",
  id: `e2e-share-public-reply-${index}`,
  author: SHARER,
  content: textDocument(text),
  createdAt: `2026-10-01T09:0${index}:00.000Z`,
  editedAt: null,
  repliesToId: null,
  reactions: [],
  fileIds: [],
  sortPath: `000${index}`,
  depth: 0,
  rootReplyId: `e2e-share-public-reply-${index}`,
});

const STORED_POST = {
  conversation: {
    id: "e2e-share-public-post",
    title: "Moving large imports onto the queue",
    author: SHARER,
    createdAt: "2026-10-01T09:00:00.000Z",
    editedAt: null,
    lastActivityAt: "2026-10-01T09:02:00.000Z",
    replyCount: 2,
    decision: null,
    reactions: [],
    content: textDocument(
      "Imports over a gigabyte time out on the request path, so they move onto the queue.",
    ),
    fileIds: [],
    callIds: [],
    participants: [SHARER],
    resources: RESOURCES_BEFORE_INTEGRATION_BLOCKS,
  },
  replies: {
    items: [
      storedReply({ index: 1, text: CITED_REPLY_TEXT }),
      storedReply({ index: 2, text: "Support wants a progress note while a big import runs." }),
    ],
    previousCursor: null,
    nextCursor: null,
    anchorId: null,
    resources: RESOURCES_BEFORE_INTEGRATION_BLOCKS,
  },
};

const STORED_DECISION = {
  decision: {
    id: "e2e-share-public-decision",
    title: "Large imports run on the queue from next week",
    summary: DECISION_SUMMARY,
    resolvedAt: "2026-10-01T09:20:00.000Z",
    url: "",
  },
  post: { title: "Moving large imports onto the queue", author: SHARER },
  resources: {
    ...RESOURCES_BEFORE_INTEGRATION_BLOCKS,
    quotes: {
      "reply:e2e-share-public-reply-1": {
        visible: true,
        authorName: SHARER.name,
        authorAvatarUrl: null,
        viewerPath: "",
        sourceKind: "reply",
        content: textDocument(CITED_REPLY_TEXT),
        createdAt: "2026-10-01T09:01:00.000Z",
        editedAt: null,
      },
    },
    decisions: {
      "e2e-share-public-decision": {
        document: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: DECISION_SUMMARY }] },
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Failed batches no longer restart an import, because we can ",
                },
                {
                  type: "text",
                  text: CITED_TEXT,
                  marks: [
                    {
                      type: "provenance",
                      attrs: {
                        sources: [
                          { kind: "reply", ref: "e2e-share-public-reply-1", quote: CITED_TEXT },
                        ],
                      },
                    },
                  ],
                },
                { type: "text", text: "." },
              ],
            },
          ],
        },
        title: "Large imports run on the queue from next week",
        status: "current",
        decidedAt: "2026-10-01T09:20:00.000Z",
        owners: [SHARER],
      },
    },
  },
};

describe("public link snapshots stored before integration blocks", () => {
  it("reads a post snapshot and writes it back with empty integration blocks", () => {
    const payload = Schema.decodeUnknownSync(PublicPostPayloadSchema)(STORED_POST);
    const rewritten = Schema.encodeSync(PublicPostPayloadSchema)(payload);

    expect(payload.conversation.resources.integrationBlocks).toStrictEqual({});
    expect(payload.replies?.resources.integrationBlocks).toStrictEqual({});
    expect(rewritten.conversation.resources.integrationBlocks).toStrictEqual({});
    expect(rewritten.replies?.resources.integrationBlocks).toStrictEqual({});
  });

  it("reads a decision snapshot and writes it back with empty integration blocks", () => {
    const payload = Schema.decodeUnknownSync(PublicDecisionPayloadSchema)(STORED_DECISION);
    const rewritten = Schema.encodeSync(PublicDecisionPayloadSchema)(payload);

    expect(payload.resources.integrationBlocks).toStrictEqual({});
    expect(payload.resources.decisions["e2e-share-public-decision"]?.status).toBe("current");
    expect(rewritten.resources.integrationBlocks).toStrictEqual({});
  });
});
