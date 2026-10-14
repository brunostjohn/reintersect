import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, HashMap, Option } from "effect";
import {
  seedAgentActor,
  seedChatCircle,
  seedChatConversation,
  seedChatMessage,
} from "#ai/tools/circleChat/testFixtures";
import { activeCircleWhere } from "#services/reintersectSearch/access";
import { loadSurfacedNotes, surfacedFor } from "./surfacedNotes";

const TEST_TIMEOUT = { timeout: 60_000 };

const BRUNO_READS = activeCircleWhere({
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
});

const memoryCitation = (memoryId: string): PostReplyHintCitation => ({
  kind: "memory",
  memoryId,
  memoryKind: "fact",
  text: "Fabia owns the rollback.",
  recordedOn: 0,
  sourceLabel: null,
  permalink: null,
});

const decisionCitation = (decisionId: string, postId: string): PostReplyHintCitation => ({
  kind: "decision",
  decisionId,
  postId,
  teamSlug: "surfaced",
  title: "Rollback owner",
  permalink: "https://example.test/decision",
});

interface SeedHintOptions {
  readonly replyId: string;
  readonly status: "answered" | "none";
  readonly answer: string | null;
  readonly citations: unknown;
}

const seedHint = Effect.fn("test.surfaced.hint")(function* ({
  replyId,
  status,
  answer,
  citations,
}: SeedHintOptions) {
  const db = yield* PrismaService;

  yield* db.postReplyHint.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      replyId,
      status,
      answer,
      citations: citations as object,
      promptVersion: "test",
      modelId: "test",
    },
  });
});

const seedDecisionIn = Effect.fn("test.surfaced.decision")(function* (postId: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${postId}-run`, postId, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: `${postId}-decision`,
      postId,
      sourceRunId: `${postId}-run`,
      titleText: "Rollback owner",
      summaryText: "Fabia owns the rollback.",
      document: textDocument("Fabia owns the rollback."),
    },
  });

  return `${postId}-decision`;
});

const twoCircles = Effect.gen(function* () {
  const shared = yield* seedChatCircle({ slug: "surfaced-shared" });
  const hidden = yield* seedChatCircle({ slug: "surfaced-hidden", memberIds: [FABIA_MEMBER_ID] });

  return { shared, hidden };
});

describe("loadSurfacedNotes", () => {
  it.effect(
    "notes an answered hint with its memory and readable Decision sources, and drops one the reader can't see",
    () =>
      Effect.gen(function* () {
        const { shared, hidden } = yield* twoCircles;

        yield* seedChatConversation({
          teamId: shared,
          id: "surfaced-seen",
          title: "Seen",
          minute: 0,
        });
        yield* seedChatConversation({
          teamId: hidden,
          id: "surfaced-unseen",
          title: "X",
          minute: 0,
        });

        const seen = yield* seedDecisionIn("surfaced-seen");
        const unseen = yield* seedDecisionIn("surfaced-unseen");

        yield* seedChatMessage({
          teamId: shared,
          id: "surfaced-question",
          text: "Who?",
          minute: 1,
        });
        yield* seedHint({
          replyId: "surfaced-question",
          status: "answered",
          answer: "Fabia owns the\n rollback.",
          citations: [
            memoryCitation("memory-rollback"),
            decisionCitation(seen, "surfaced-seen"),
            decisionCitation(unseen, "surfaced-unseen"),
          ],
        });

        const notes = yield* loadSurfacedNotes({
          messageIds: ["surfaced-question"],
          circleWhere: BRUNO_READS,
        });

        expect(surfacedFor(notes, "surfaced-question")).toEqual([
          `Reintersect's hint under this message, not the author's words: "Fabia owns the rollback." Sources: memory memory-rollback, Decision ${seen} in conversation surfaced-seen.`,
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "points a proactive message at the other conversation only when the reader can see its circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const agentId = yield* seedAgentActor;
        const { shared, hidden } = yield* twoCircles;

        yield* seedChatConversation({
          teamId: shared,
          id: "surfaced-near",
          title: "Near",
          minute: 0,
        });
        yield* seedChatConversation({
          teamId: hidden,
          id: "surfaced-far",
          title: "Far",
          minute: 0,
        });
        yield* Effect.forEach(
          ["surfaced-same-near", "surfaced-same-far"],
          (id, index) =>
            seedChatMessage({
              teamId: shared,
              id,
              text: "This is being talked about somewhere else too.",
              minute: index + 1,
              authorId: agentId,
            }),
          { discard: true },
        );
        yield* db.proactiveMessage.createMany({
          data: [
            {
              teamId: shared,
              messageId: "surfaced-same-near",
              kind: "same_topic",
              relatedPostId: "surfaced-near",
              citations: ["surfaced-earlier"],
            },
            {
              teamId: shared,
              messageId: "surfaced-same-far",
              kind: "same_topic",
              relatedPostId: "surfaced-far",
              dismissedAt: new Date("2026-10-12T10:00:00.000Z"),
            },
          ],
        });

        const notes = yield* loadSurfacedNotes({
          messageIds: ["surfaced-same-near", "surfaced-same-far"],
          circleWhere: BRUNO_READS,
        });

        expect(surfacedFor(notes, "surfaced-same-near")).toEqual([
          "Reintersect posted this message on its own because the same topic is being discussed in another conversation. It points to the other conversation surfaced-near in surfaced-shared. It cites messages surfaced-earlier.",
        ]);
        expect(surfacedFor(notes, "surfaced-same-far")).toEqual([
          "Reintersect posted this message on its own because the same topic is being discussed in another conversation. Someone in the circle dismissed it.",
        ]);
        expect(JSON.stringify(HashMap.toEntries(notes))).not.toContain("surfaced-far");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );

  it.effect(
    "notes why a reference matters and skips hints the UI would not show",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { shared } = yield* twoCircles;

        yield* Effect.forEach(
          ["surfaced-linked", "surfaced-unanswered", "surfaced-garbled"],
          (id, index) => seedChatMessage({ teamId: shared, id, text: id, minute: index + 1 }),
          { discard: true },
        );
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Github",
            externalRef: "github:reintersect/app#42",
            url: "https://github.com/reintersect/app/pull/42",
            title: "Ship the rollback switch",
            description: "",
            details: {},
          },
        });
        yield* db.referenceContext.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            commentId: "surfaced-linked",
            hostKey: "surfaced-linked",
            provider: "Github",
            externalRef: "github:reintersect/app#42",
            status: "ready",
            line: "It is the switch the rollback plan depends on.",
          },
        });
        yield* seedHint({
          replyId: "surfaced-unanswered",
          status: "none",
          answer: null,
          citations: [],
        });
        yield* seedHint({
          replyId: "surfaced-garbled",
          status: "answered",
          answer: "Fabia owns it.",
          citations: [{ kind: "rumour" }],
        });

        const notes = yield* loadSurfacedNotes({
          messageIds: ["surfaced-linked", "surfaced-unanswered", "surfaced-garbled"],
          circleWhere: BRUNO_READS,
        });

        expect(surfacedFor(notes, "surfaced-linked")).toEqual([
          `Reintersect's why-it-matters line for the Github reference github:reintersect/app#42, not the author's words: "It is the switch the rollback plan depends on."`,
        ]);
        expect(Option.isNone(HashMap.get(notes, "surfaced-unanswered"))).toBe(true);
        expect(Option.isNone(HashMap.get(notes, "surfaced-garbled"))).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
