import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { getPublicLinkPermalink } from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { seedDecision } from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "./testFixtures";
import { loadViewPublicTargets } from "./viewPublicTargets";
import { minutesAfterBase, seedPost } from "./viewTestFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const reference = (identifier: string): JSONContent => ({
  type: "externalReference",
  attrs: {
    provider: "reintersect",
    identifier,
    url: "https://app.reintersect.com/agents/unused",
    title: null,
  },
});

interface SeedLinkOptions {
  readonly kind: "post" | "decision" | "agentChat";
  readonly organizationId?: string;
  readonly title: string;
  readonly postId?: string;
  readonly decisionId?: string;
  readonly agentConversationId?: string;
  readonly frozen: boolean;
}

const seedChat = Effect.fn(function* (title: string, deletedAt: Date | null = null) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversation.create({
    data: {
      id: createId(),
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title,
      deletedAt,
    },
  });
});

const seedLink = Effect.fn(function* ({
  frozen,
  organizationId = REINTERSECT_ORG_ID,
  ...data
}: SeedLinkOptions) {
  const db = yield* PrismaService;

  const token = yield* generateShareToken;
  const link = yield* db.publicLink.create({
    data: {
      organizationId,
      createdById: BRUNO_MEMBER_ID,
      snapshotAt: new Date(),
      token,
      ...data,
    },
  });

  if (frozen) {
    yield* db.publicLinkSnapshot.create({
      data: { publicLinkId: link.id, token, payload: {}, media: [] },
    });
  }

  return getPublicLinkPermalink({ origin: shareUrl, kind: data.kind, token });
});

describe("loadViewPublicTargets", () => {
  it.effect("finds the live public pages of the things a page references and no others", () =>
    Effect.gen(function* () {
      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const decided = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Pilot scope",
        createdAt: minutesAfterBase(0),
      });
      const decisionId = yield* seedDecision({
        postId: decided.id,
        titleText: "Ship the pilot",
        createdAt: minutesAfterBase(1),
      });
      const chat = yield* seedChat("Pricing research");
      const otherChat = yield* seedChat("Still freezing");
      const deletedChat = yield* seedChat("Deleted research", minutesAfterBase(2));
      const foreignChat = yield* seedChat("Another workspace");
      const postUrl = yield* seedLink({
        kind: "post",
        title: "Pilot scope",
        postId: decided.id,
        frozen: true,
      });
      const decisionUrl = yield* seedLink({
        kind: "decision",
        title: "Ship the pilot",
        postId: decided.id,
        decisionId,
        frozen: true,
      });
      const chatUrl = yield* seedLink({
        kind: "agentChat",
        title: "Pricing research",
        agentConversationId: chat.id,
        frozen: true,
      });

      yield* seedLink({
        kind: "agentChat",
        title: "Still freezing",
        agentConversationId: otherChat.id,
        frozen: false,
      });
      yield* seedLink({
        kind: "agentChat",
        title: "Deleted research",
        agentConversationId: deletedChat.id,
        frozen: true,
      });
      yield* seedLink({
        kind: "agentChat",
        title: "Another workspace",
        organizationId: SANDBOX_ORG_ID,
        agentConversationId: foreignChat.id,
        frozen: true,
      });

      const targets = yield* loadViewPublicTargets({
        orgId: REINTERSECT_ORG_ID,
        documents: [
          {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  reference(`decision:${decisionId}`),
                  reference(`agent:${chat.id}`),
                  reference(`agent:${otherChat.id}`),
                  reference(`agent:${deletedChat.id}`),
                  reference(`agent:${foreignChat.id}`),
                  reference(`post:${decided.id}`),
                ],
              },
            ],
          },
        ],
      });

      expect(HashMap.size(targets)).toBe(3);
      expect(Option.getOrThrow(HashMap.get(targets, `post:${decided.id}`))).toStrictEqual({
        url: postUrl,
        title: "Pilot scope",
      });
      expect(Option.getOrThrow(HashMap.get(targets, `decision:${decisionId}`))).toStrictEqual({
        url: decisionUrl,
        title: "Ship the pilot",
      });
      expect(Option.getOrThrow(HashMap.get(targets, `agent:${chat.id}`))).toStrictEqual({
        url: chatUrl,
        title: "Pricing research",
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips the database for a page that references nothing in Reintersect", () =>
    Effect.gen(function* () {
      const targets = yield* loadViewPublicTargets({
        orgId: REINTERSECT_ORG_ID,
        documents: [{ type: "doc", content: [] }],
      });

      expect(HashMap.size(targets)).toBe(0);
    }).pipe(Effect.provide(TestLayer)),
  );
});
