import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { type DecisionConversation, prepareDecisionConversation } from "@reintersect/decisions";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { createDecisionResourcesInTransaction } from "#decisions/decisionResources";

const MISSING_REF = "web:https://example.com/missing";
const EXISTING_REF = "web:https://example.com/existing";
const MISSING_URL = "https://example.com/missing";

const conversation = {
  schemaVersion: "1",
  conversationId: ALL_HANDS_DISCUSSION_POST_ID,
  referenceTime: "2026-09-20T12:00:00.000Z",
  timezone: "UTC",
  anchorMessageId: null,
  title: [{ type: "text", text: "Keep the supporting resource" }],
  members: [{ memberId: "decision-resource-author", displayName: "Author" }],
  references: [
    {
      referenceId: MISSING_REF,
      kind: "resource",
      label: "Missing resource snapshot",
      emoji: null,
      provider: "web",
      identifier: MISSING_URL,
      url: MISSING_URL,
      contextLabel: null,
      objectKind: "page",
      state: null,
      linkedToPost: false,
      parts: [],
      coverage: "partial",
      omittedKinds: ["body"],
      capturedAt: "2026-09-20T12:00:00.000Z",
      unavailableReason: "pending",
    },
    {
      referenceId: EXISTING_REF,
      kind: "resource",
      label: "Decision snapshot label",
      emoji: null,
      provider: "web",
      identifier: EXISTING_REF,
      url: "https://example.com/decision-snapshot",
      contextLabel: null,
      objectKind: "page",
      state: null,
      linkedToPost: false,
      parts: [],
      coverage: "complete",
      omittedKinds: [],
      capturedAt: "2026-09-20T12:00:00.000Z",
      unavailableReason: "gone",
    },
  ],
  messages: [
    {
      messageId: "decision-resource-message",
      kind: "post",
      authorMemberId: "decision-resource-author",
      parentMessageId: null,
      createdAt: "2026-09-20T11:00:00.000Z",
      content: [{ type: "text", text: "The page is temporarily unavailable." }],
    },
  ],
} satisfies DecisionConversation;

const citedDocument: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "The source is pending.",
          marks: [
            {
              type: "provenance",
              attrs: {
                sources: [
                  {
                    kind: "resource",
                    provider: "web",
                    ref: MISSING_REF,
                    label: "Missing resource snapshot",
                    url: MISSING_URL,
                    part: {
                      partId: "body",
                      kind: "body",
                      url: null,
                      author: null,
                      bot: false,
                    },
                    quote: "The page is temporarily unavailable.",
                    via: null,
                  },
                ],
              },
            },
          ],
        },
      ],
    },
  ],
};

describe("decision resource publication", () => {
  it.effect("persists citation snapshots and links missing or existing connector resources", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const orgId = yield* db.team.findUniqueOrThrow({
        where: { id: ALL_HANDS_TEAM_ID },
        select: { orgId: true },
      });
      const existingGoneAt = new Date("2026-09-19T12:00:00.000Z");
      const existingUrl = "https://example.com/stored-metadata";
      const existing = yield* db.connectorResource.create({
        data: {
          organizationId: orgId.orgId,
          provider: "Web",
          externalRef: EXISTING_REF,
          url: existingUrl,
          title: "Stored resource title",
          description: "Stored resource description",
          details: connectorResourceRefDetails({
            provider: "Web",
            externalRef: EXISTING_REF,
            url: existingUrl,
          }),
          goneAt: existingGoneAt,
        },
        select: { id: true },
      });
      const runId = createId();
      const decisionId = createId();
      yield* db.teamMessageBoardPostDecisionRun.create({
        data: { id: runId, postId: ALL_HANDS_DISCUSSION_POST_ID },
      });
      yield* db.teamMessageBoardPostDecision.create({
        data: {
          id: decisionId,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          sourceRunId: runId,
          titleText: "Keep the supporting resource",
          document: citedDocument,
          summaryText: "The source remains cited while unavailable.",
        },
      });
      const prepared = yield* prepareDecisionConversation(conversation);

      expect(
        yield* createDecisionResourcesInTransaction({
          decisionId,
          teamId: ALL_HANDS_TEAM_ID,
          conversation: prepared,
          document: citedDocument,
        }),
      ).toBe(2);

      const resources = yield* db.teamMessageBoardPostDecisionResource.findMany({
        where: { decisionId },
        include: { resource: true },
        orderBy: { rank: "asc" },
      });

      expect(resources).toMatchObject([
        {
          externalRef: MISSING_REF,
          connectorResourceId: expect.any(String),
          label: "Missing resource snapshot",
          url: MISSING_URL,
          citationCount: 1,
          coverage: "partial",
          unavailableReason: "pending",
          resource: {
            externalRef: MISSING_REF,
            title: "Missing resource snapshot",
            url: MISSING_URL,
            goneAt: null,
          },
        },
        {
          externalRef: EXISTING_REF,
          connectorResourceId: existing.id,
          label: "Decision snapshot label",
          url: "https://example.com/decision-snapshot",
          citationCount: 0,
          coverage: "complete",
          unavailableReason: "gone",
          resource: {
            id: existing.id,
            externalRef: EXISTING_REF,
            title: "Stored resource title",
            url: existingUrl,
            description: "Stored resource description",
            goneAt: existingGoneAt,
          },
        },
      ]);
      expect(resources[0]?.connectorResourceId).toBe(resources[0]?.resource?.id);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
