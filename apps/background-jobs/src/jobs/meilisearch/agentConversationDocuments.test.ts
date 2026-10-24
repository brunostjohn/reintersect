import type { AgentConversationRow } from "./agentConversationDocuments";
import { describe, expect, it } from "@effect/vitest";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Effect } from "effect";
import { buildAgentConversationDocument } from "./agentConversationDocuments";

const FIRST_AT = new Date("2026-09-10T08:00:00.000Z");
const SECOND_AT = new Date("2026-09-10T09:00:00.000Z");

const paragraph = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const turnState = (messageCount: number) => ({
  ongoingStreamId: null,
  generationRequestedAt: null,
  generationRequestedById: null,
  hasError: false,
  queuePausedAt: null,
  eventCount: messageCount,
  messageCount,
  todos: null,
  todoListVersion: null,
  todoListCompletedAt: null,
});

const row = (overrides: Partial<AgentConversationRow>) =>
  ({
    assistantMessages: [
      {
        createdAt: SECOND_AT,
        id: "assistant-1",
        segments: [{ part: { type: "text", text: "The replica is caught up." } }],
      },
      { createdAt: SECOND_AT, id: "assistant-empty", segments: [] },
    ],
    conversationType: "reintersect",
    createdAt: FIRST_AT,
    deletedAt: null,
    id: "conversation-1",
    memberId: "member-owner",
    state: turnState(3),
    organizationId: "org-1",
    purpose: "chat",
    sharedWithCircles: [{ teamId: "circle-1" }],
    sharedWithMembers: [{ memberId: "member-shared" }],
    title: "Replica lag",
    updatedAt: SECOND_AT,
    userMessages: [
      {
        authorId: "member-owner",
        content: paragraph("Second question"),
        createdAt: SECOND_AT,
        id: "user-2",
      },
      {
        authorId: "member-owner",
        content: paragraph("How far behind is the replica?"),
        createdAt: FIRST_AT,
        id: "user-1",
      },
    ],
    ...overrides,
  }) as AgentConversationRow;

describe("buildAgentConversationDocument", () => {
  it.effect("summarises a conversation from its first message and lists every reader", () =>
    Effect.gen(function* () {
      const document = yield* buildAgentConversationDocument(row({}));

      expect(document).toStrictEqual({
        id: "conversation-1",
        orgId: "org-1",
        ownerMemberId: "member-owner",
        title: "Replica lag",
        summary: "How far behind is the replica?",
        memberIds: ["member-owner", "member-shared"],
        circleIds: ["circle-1"],
        messageIds: ["agent_user-2", "agent_user-1", "agent_assistant-1"],
        messageCount: 3,
        agentKind: "reintersect",
        purpose: "chat",
        createdAt: Math.floor(FIRST_AT.getTime() / 1000),
        updatedAt: Math.floor(SECOND_AT.getTime() / 1000),
      });
    }).pipe(Effect.provide(PosthogTestLayer)),
  );

  it.effect("drops a member from readership as soon as their share is revoked", () =>
    Effect.gen(function* () {
      const document = yield* buildAgentConversationDocument(row({ sharedWithMembers: [] }));

      expect(document.memberIds).toStrictEqual(["member-owner"]);
    }).pipe(Effect.provide(PosthogTestLayer)),
  );

  it.effect("leaves an empty assistant turn out of the message foreign keys", () =>
    Effect.gen(function* () {
      const document = yield* buildAgentConversationDocument(row({}));

      expect(document.messageIds).not.toContain("agent_assistant-empty");
    }).pipe(Effect.provide(PosthogTestLayer)),
  );

  it.effect("names an untitled conversation and tolerates one with no messages", () =>
    Effect.gen(function* () {
      const document = yield* buildAgentConversationDocument(
        row({ assistantMessages: [], state: turnState(0), title: null, userMessages: [] }),
      );

      expect(document.title).toBe("Untitled conversation");
      expect(document.summary).toBe("");
      expect(document.messageIds).toStrictEqual([]);
    }).pipe(Effect.provide(PosthogTestLayer)),
  );

  it.effect(
    "names the opening message's images in assetText and keeps them out of the summary",
    () =>
      Effect.gen(function* () {
        const document = yield* buildAgentConversationDocument(
          row({
            userMessages: [
              {
                authorId: "member-owner",
                content: {
                  type: "doc",
                  content: [
                    ...paragraph("What is wrong with this chart?").content,
                    { type: "image", attrs: { id: "asset-chart", title: "chart.png" } },
                  ],
                },
                createdAt: FIRST_AT,
                id: "user-1",
              },
            ],
          }),
        );

        expect(document).toMatchObject({
          summary: "What is wrong with this chart?",
          assetText: '[image "chart.png"]',
        });
      }).pipe(Effect.provide(PosthogTestLayer)),
  );

  it.effect("carries the coding agent that owns the conversation", () =>
    Effect.gen(function* () {
      const document = yield* buildAgentConversationDocument(
        row({ conversationType: "claudeCode", purpose: "execute" }),
      );

      expect(document.agentKind).toBe("claudeCode");
      expect(document.purpose).toBe("execute");
    }).pipe(Effect.provide(PosthogTestLayer)),
  );
});
