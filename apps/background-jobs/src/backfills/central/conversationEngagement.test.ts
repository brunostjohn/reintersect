import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Order, TestClock } from "effect";
import { ConversationEngagementBackfill } from "./conversationEngagement";

const CUTOFF = new Date("2026-06-01T00:00:00.000Z");
const BEFORE = new Date("2026-01-01T00:00:00.000Z");
const AFTER = new Date("2026-07-01T00:00:00.000Z");
const EVERYWHERE: BackfillScope = { kind: "all" };
const CIRCLE = "engagement-chat";
const LATE_CIRCLE = "engagement-late";
const EMPTY_DOCUMENT = { type: "doc", content: [] };

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

interface SeedConversation {
  readonly id: string;
  readonly teamId: string;
  readonly engaged: boolean;
  readonly createdAt: Date;
  readonly messages: ReadonlyArray<{ readonly authorId: string; readonly text: string }>;
}

const CONVERSATIONS: ReadonlyArray<SeedConversation> = [
  {
    id: "fyi",
    teamId: CIRCLE,
    engaged: true,
    createdAt: BEFORE,
    messages: [
      { authorId: BRUNO_MEMBER_ID, text: "TestFlight build 412 is up" },
      { authorId: BRUNO_MEMBER_ID, text: "it has the new onboarding" },
    ],
  },
  {
    id: "question",
    teamId: CIRCLE,
    engaged: false,
    createdAt: BEFORE,
    messages: [
      { authorId: BRUNO_MEMBER_ID, text: "TestFlight build 413 is up" },
      { authorId: FABIA_MEMBER_ID, text: "does it fix the login crash?" },
    ],
  },
  {
    id: "doing",
    teamId: CIRCLE,
    engaged: false,
    createdAt: BEFORE,
    messages: [{ authorId: BRUNO_MEMBER_ID, text: "the agent is on the signup bug" }],
  },
  {
    id: "thread",
    teamId: CIRCLE,
    engaged: false,
    createdAt: BEFORE,
    messages: [
      { authorId: BRUNO_MEMBER_ID, text: "waiting to order food until Fabia arrives" },
      { authorId: FABIA_MEMBER_ID, text: "ten minutes out" },
      { authorId: BRUNO_MEMBER_ID, text: "the usual place" },
      { authorId: FABIA_MEMBER_ID, text: "the usual place works" },
    ],
  },
  {
    id: "late",
    teamId: CIRCLE,
    engaged: true,
    createdAt: AFTER,
    messages: [{ authorId: BRUNO_MEMBER_ID, text: "posted after the cutoff" }],
  },
  {
    id: "late-circle",
    teamId: LATE_CIRCLE,
    engaged: true,
    createdAt: AFTER,
    messages: [{ authorId: BRUNO_MEMBER_ID, text: "a circle that started after the cutoff" }],
  },
];

const messageId = (postId: string, index: number) => `${postId}-message-${index}`;

const seedFixture = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.createMany({
    data: Array.map([CIRCLE, LATE_CIRCLE], (id) => ({
      id,
      orgId: REINTERSECT_ORG_ID,
      kind: "chat" as const,
      name: id,
      slug: id,
      emoji: "💬",
      createdAt: BEFORE,
    })),
  });
  yield* db.teamMessageBoardPost.createMany({
    data: Array.map(CONVERSATIONS, ({ id, teamId, createdAt }) => ({
      id,
      teamId,
      authorId: BRUNO_MEMBER_ID,
      title: EMPTY_DOCUMENT,
      content: EMPTY_DOCUMENT,
      fromChat: true,
      createdAt,
      updatedAt: createdAt,
    })),
  });
  yield* db.teamMessageBoardPostCounts.createMany({
    data: Array.map(CONVERSATIONS, ({ id, messages }) => ({ id, commentCount: messages.length })),
  });
  yield* db.conversationCard.createMany({
    data: Array.map(CONVERSATIONS, ({ id, teamId, engaged, createdAt }) => ({
      id,
      teamId,
      titleText: id,
      engaged,
      createdAt,
    })),
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: Array.flatMap(CONVERSATIONS, ({ id, teamId, createdAt, messages }) =>
      Array.map(messages, ({ authorId, text }, index) => ({
        id: messageId(id, index),
        teamId,
        postId: id,
        authorId,
        content: doc(text),
        createdAt,
      })),
    ),
  });
  yield* db.conversationMember.createMany({
    data: Array.map(
      [
        { postId: "fyi", memberId: BRUNO_MEMBER_ID, messageCount: 2 },
        { postId: "thread", memberId: BRUNO_MEMBER_ID, messageCount: 2 },
        { postId: "thread", memberId: FABIA_MEMBER_ID, messageCount: 2 },
      ],
      (member) => ({
        ...member,
        id: `${member.postId}-${member.memberId}`,
        teamId: CIRCLE,
        participant: true,
      }),
    ),
  });
  yield* db.messageActLog.createMany({
    data: Array.map(
      [
        { messageId: messageId("fyi", 0), acts: ["status_update"] },
        { messageId: messageId("fyi", 1), acts: ["status_update"] },
        { messageId: messageId("question", 0), acts: ["status_update"] },
        { messageId: messageId("question", 1), acts: ["question"] },
      ],
      (logged) => ({ ...logged, teamId: CIRCLE, rulesVersion: "test", path: "status" }),
    ),
  });
  yield* db.conversationStatusChange.createMany({
    data: Array.map(
      [
        { id: "to-doing", fromPhase: "discussing" as const, toPhase: "doing" as const },
        { id: "doing-expired", fromPhase: "doing" as const, toPhase: "discussing" as const },
      ],
      (change) => ({
        ...change,
        teamId: CIRCLE,
        postId: "doing",
        source: "machine" as const,
        evidenceAt: BEFORE,
        createdAt: BEFORE,
      }),
    ),
  });
  yield* TestClock.setTime(Date.now());
});

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const readCards = Effect.flatMap(PrismaService, (db) =>
  db.conversationCard
    .findMany({
      where: { teamId: { in: [CIRCLE, LATE_CIRCLE] } },
      select: { id: true, engaged: true, updatedAt: true },
    })
    .pipe(Effect.map((rows) => Array.sort(rows, BY_ID))),
);

const processRequest = (
  teamId: string,
  scope: BackfillScope = EVERYWHERE,
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id: teamId, workspaceIds: [], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const discover = (scope: BackfillScope) =>
  ConversationEngagementBackfill.discover({ scope, cutoff: CUTOFF, cursor: null, parameters: {} });

const testLayer = () => createAllDbsLayer({ seed: true });

describe("ConversationEngagementBackfill", () => {
  it.effect(
    "discovers chat circles with conversations from before the cutoff, inside the scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const everywhere = Array.map((yield* discover(EVERYWHERE)).items, ({ id }) => id);
        const elsewhere = yield* discover({ kind: "workspaces", workspaceIds: ["elsewhere"] });

        expect(everywhere).toContain(CIRCLE);
        expect(everywhere).not.toContain(LATE_CIRCLE);
        expect(elsewhere.items).toEqual([]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "stores whether each conversation is engaged, both ways, and changes nothing on a rerun",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* ConversationEngagementBackfill.process(processRequest(CIRCLE));
        const written = yield* readCards;
        const rerun = yield* ConversationEngagementBackfill.process(processRequest(CIRCLE));

        expect(result).toEqual({ status: "succeeded", metrics: { engaged: 3, unengaged: 1 } });
        expect(Array.map(written, ({ id, engaged }) => ({ id, engaged }))).toEqual([
          { id: "doing", engaged: true },
          { id: "fyi", engaged: false },
          { id: "late", engaged: true },
          { id: "late-circle", engaged: true },
          { id: "question", engaged: true },
          { id: "thread", engaged: true },
        ]);
        expect(rerun).toEqual(result);
        expect(yield* readCards).toEqual(written);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "skips a circle outside the run's scope",
    () =>
      Effect.gen(function* () {
        yield* seedFixture;

        const result = yield* ConversationEngagementBackfill.process(
          processRequest(CIRCLE, { kind: "workspaces", workspaceIds: ["elsewhere"] }),
        );

        expect(result).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(yield* readCards).toContainEqual(
          expect.objectContaining({ id: "fyi", engaged: true }),
        );
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
