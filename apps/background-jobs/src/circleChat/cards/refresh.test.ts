import type { SendAtOptions } from "#circleChat/cards/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { RULES_VERSION } from "@reintersect/chat-structuring/rules";
import { ALL_HANDS_TEAM_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatSystemMutators, postClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, FABIA_CTX, runMutator } from "@reintersect/zero/test";
import { Effect, Option, TestClock } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { runCardRefresh } from "#circleChat/cards/refresh";
import { cardTestLayer, sendAt, settledAnswer } from "#circleChat/cards/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";

const ids = { proposal: "", agreement: "" };

const agreedAnswers = (task: string): unknown => {
  if (task === "status") {
    return {
      statusId: "discussing",
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds: [],
      confidence: 0.7,
      relayed: [],
    };
  }
  if (task === "settled") {
    return settledAnswer({
      proposalId: ids.proposal,
      acceptanceIds: [ids.agreement],
      statement: "Ship the pricing page on Friday",
    });
  }
  if (task === "line")
    return { line: "Bruno and Fabia agreed on Friday, and Fabia owns the copy", show: true };

  return { title: "Pricing page ship date" };
};

const send = (options: Omit<SendAtOptions, "createdAt">) =>
  sendAt({ ...options, createdAt: Date.now() });

const PERSON_TITLE_ANSWERS: Record<string, unknown> = {
  status: {
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.6,
    relayed: [],
  },
  line: { line: "Fabia is writing the launch email", show: true },
  title: { title: "A title nobody asked for" },
};

describe("runCardRefresh", () => {
  it.effect(
    "settles Agreed in the state lane, then titles and describes it at the revision after",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        ids.proposal = yield* send({
          ctx: BRUNO_CTX,
          text: "let's ship the pricing page on friday",
        });
        ids.agreement = yield* send({
          ctx: FABIA_CTX,
          text: "agreed, friday works",
          replyToMessageId: ids.proposal,
        });

        const postId = createId();

        yield* ensureAgentActor;
        yield* runMutator(circleChatSystemMutators.applyStructuring, {
          args: {
            teamId: ALL_HANDS_TEAM_ID,
            requestKey: createId(),
            newConversations: [{ key: "N1", postId, titleText: "Pricing" }],
            placements: [ids.proposal, ids.agreement].map((messageId) => ({
              messageId,
              conversation: "new:N1",
            })),
            cardUpdates: [],
            phaseChanges: [],
          },
          ctx: BRUNO_CTX,
        });
        yield* TestClock.setTime(Date.now() + 5 * 60_000);

        const before = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const requestKey = createId();
        const result = yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const rows = yield* db.cardTaskLog.findMany({
          where: { requestKey },
          orderBy: { task: "asc" },
        });

        expect(result).toEqual({
          _tag: "Refreshed",
          revision: before.revision + 2,
          applied: true,
          phaseChanged: true,
          deferredAskAtMs: Option.none(),
          lineRetryAtMs: Option.none(),
        });
        expect(card).toMatchObject({
          revision: before.revision + 2,
          titleText: "Pricing page ship date",
          titleSource: "machine",
          whereStands: "Bruno and Fabia agreed on Friday, and Fabia owns the copy",
          phase: "agreed",
          agreedStatement: "Ship the pricing page on Friday",
          agreedMessageId: ids.proposal,
          agreedEvidenceMessageIds: [ids.proposal, ids.agreement],
          agreedProposalScore: 1,
        });
        expect(card.agreedAt).not.toBeNull();
        expect(
          rows.map(({ task, role, outcome, cardRevision }) => ({
            task,
            role,
            outcome,
            cardRevision,
          })),
        ).toEqual(
          ["title", "line", "settled"].map((task) => ({
            task,
            role: "primary",
            outcome: "applied",
            cardRevision: before.revision + (task === "settled" ? 1 : 2),
          })),
        );
        expect(rows[0]?.input).toMatchObject({ card: { id: postId, messageCount: 2 } });
        expect(rows[2]).toMatchObject({
          input: { state: { phase: "discussing", revision: before.revision } },
          rulesVersion: RULES_VERSION,
          conversationId: postId,
          problems: [],
          repaired: false,
        });
        expect(
          yield* db.conversationStatusChange.findMany({
            where: { postId, toPhase: "agreed" },
            select: { source: true, evidenceMessageIds: true },
          }),
        ).toEqual([{ source: "machine", evidenceMessageIds: [ids.proposal, ids.agreement] }]);
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(cardTestLayer(agreedAnswers)),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "never touches a person's title",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const postId = createId();
        const createdAt = Date.now();

        yield* runMutator(postClientMutators.create, {
          args: {
            id: postId,
            teamSlug: "all-hands",
            title: textDocument("Launch plan"),
            content: textDocument("Kick-off notes"),
            createdAt,
            eventId: createUlid(createdAt),
          },
          ctx: BRUNO_CTX,
        });
        yield* send({ ctx: BRUNO_CTX, text: "who is writing the launch email?", postId });
        yield* send({ ctx: FABIA_CTX, text: "I can take it", postId });
        yield* TestClock.setTime(Date.now() + 60 * 60_000);

        const requestKey = createId();

        yield* runCardRefresh({ teamId: ALL_HANDS_TEAM_ID, postId, requestKey });

        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: postId } });
        const tasks = yield* db.cardTaskLog.findMany({
          where: { requestKey },
          select: { task: true },
        });

        expect(card).toMatchObject({ titleText: "Launch plan", titleSource: "person" });
        expect(tasks.map(({ task }) => task)).not.toContain("title");
      }).pipe(
        Effect.locally(MemoryFeatureGateOverride, true),
        Effect.provide(cardTestLayer((task) => PERSON_TITLE_ANSWERS[task])),
      ),
    { timeout: 60_000 },
  );
});
