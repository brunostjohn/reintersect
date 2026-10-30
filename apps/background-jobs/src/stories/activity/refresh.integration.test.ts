import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  codingSessionSourceKey,
  conversationSourceKey,
  memberStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { gateColumns } from "@reintersect/zero/helpers";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, TestClock } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { seedImportedAuthors, seedImportedThread } from "#stories/units/authorTestFixtures";
import { CODING_SESSION_SPLIT_CHARS } from "#stories/units/codingPrompts";
import { STORY_ACTIVITY_DAYS, storyActivitySince } from "./contract.ts";
import { refreshStoryActivityDays } from "./refresh.ts";

const NOW = Date.parse("2026-10-24T12:00:00.000Z");

const MONDAY = new Date("2026-10-20T09:00:00.000Z");

const TUESDAY = new Date("2026-10-21T15:30:00.000Z");

const LONG_AGO = new Date("2026-07-01T09:00:00.000Z");

const BRUNO_GATE = memberStoryGate(BRUNO_MEMBER_ID);

interface SourceOptions {
  readonly storyId: string;
  readonly kind: "conversation" | "codingSession";
  readonly sourceKey: string;
  readonly columns: { readonly postId: string } | { readonly codingSessionId: string };
  readonly gate: StoryGate | null;
}

const seedSource = ({ storyId, kind, sourceKey, columns, gate }: SourceOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.create({
      data: {
        storyId,
        organizationId: REINTERSECT_ORG_ID,
        kind,
        sourceKey,
        ...columns,
        ...gateColumns(gate),
        assignedBy: "machine",
        assignedRule: "cluster",
        state: "active",
        occurredAt: LONG_AGO,
        lastActivityAt: TUESDAY,
      },
      select: { id: true },
    }),
  );

const seedWorld = Effect.gen(function* () {
  const db = yield* PrismaService;

  const postId = createId();
  const sessionId = createId();
  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      title: "Launch",
      createdByKind: "agent",
    },
    select: { id: true },
  });

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Launch plan"),
      content: textDocument("Should we launch the beta on Friday?"),
      createdAt: MONDAY,
    },
  });
  yield* db.teamMessageBoardPostComment.createMany({
    data: [
      {
        id: `${postId}-monday`,
        postId,
        authorId: AUSTIN_MEMBER_ID,
        content: textDocument("Friday works if QA signs off."),
        createdAt: MONDAY,
      },
      {
        id: `${postId}-tuesday`,
        postId,
        authorId: BRUNO_MEMBER_ID,
        content: textDocument("QA signed off."),
        createdAt: TUESDAY,
      },
      {
        id: `${postId}-internal`,
        postId,
        authorId: BRUNO_MEMBER_ID,
        content: textDocument("Internal note."),
        createdAt: TUESDAY,
        internal: true,
      },
      {
        id: `${postId}-old`,
        postId,
        authorId: AUSTIN_MEMBER_ID,
        content: textDocument("Way back."),
        createdAt: LONG_AGO,
      },
    ],
  });
  yield* db.agentCodingSession.create({
    data: {
      id: sessionId,
      organizationId: REINTERSECT_ORG_ID,
      memberId: BRUNO_MEMBER_ID,
      host: "claudeCode",
      hostSessionId: sessionId,
      lastEventAt: TUESDAY,
    },
  });
  yield* db.agentCodingSessionEvent.createMany({
    data: [
      { sessionId, seq: 0, role: "person", text: "Fix the beta flag", observedAt: TUESDAY },
      { sessionId, seq: 1, role: "agent", text: "Done", observedAt: TUESDAY },
      { sessionId, seq: 2, role: "person", text: "Ship it", observedAt: TUESDAY },
    ],
  });

  yield* seedSource({
    storyId: story.id,
    kind: "conversation",
    sourceKey: conversationSourceKey(postId),
    columns: { postId },
    gate: null,
  });

  const coding = yield* seedSource({
    storyId: story.id,
    kind: "codingSession",
    sourceKey: codingSessionSourceKey(sessionId),
    columns: { codingSessionId: sessionId },
    gate: BRUNO_GATE,
  });

  yield* db.storyActivityDay.create({
    data: { storyId: story.id, day: LONG_AGO, ...gateColumns(null), count: 7 },
  });

  return { storyId: story.id, codingSourceId: coding.id };
});

const activityRows = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyActivityDay.findMany({
      where: { storyId },
      orderBy: [{ day: "asc" }, { gateKey: "asc" }],
      select: {
        id: true,
        day: true,
        gateKind: true,
        gateKey: true,
        gateMemberId: true,
        count: true,
      },
    }),
  );

describe("refreshStoryActivityDays", () => {
  it("starts the window on the UTC day 89 days before today", () => {
    expect(new Date(storyActivitySince(NOW))).toStrictEqual(new Date("2026-07-27T00:00:00.000Z"));
    expect(STORY_ACTIVITY_DAYS).toBe(90);
  });

  it.effect(
    "counts people's activity per day and gate, and rewrites the window idempotently",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const { storyId, codingSourceId } = yield* seedWorld;

        const first = yield* refreshStoryActivityDays(storyId);
        const rows = yield* activityRows(storyId);
        const again = yield* refreshStoryActivityDays(storyId);
        const unchanged = yield* activityRows(storyId);

        expect(first).toStrictEqual({ days: 3, changed: 3, removed: 1 });
        expect(rows).toMatchObject([
          {
            day: new Date("2026-10-20T00:00:00.000Z"),
            gateKind: "story",
            gateKey: "story",
            gateMemberId: null,
            count: 2,
          },
          {
            day: new Date("2026-10-21T00:00:00.000Z"),
            gateKind: "member",
            gateKey: BRUNO_GATE,
            gateMemberId: BRUNO_MEMBER_ID,
            count: 2,
          },
          {
            day: new Date("2026-10-21T00:00:00.000Z"),
            gateKind: "story",
            gateKey: "story",
            gateMemberId: null,
            count: 1,
          },
        ]);
        expect(again).toStrictEqual({ days: 3, changed: 0, removed: 0 });
        expect(unchanged).toStrictEqual(rows);

        yield* db.storySource.update({
          where: { id: codingSourceId },
          data: { state: "removed", stateChangedAt: new Date(NOW) },
        });

        const removed = yield* refreshStoryActivityDays(storyId);
        const left = yield* activityRows(storyId);

        expect(removed).toStrictEqual({ days: 2, changed: 0, removed: 1 });
        expect(Array.map(left, ({ gateKey, count }) => ({ gateKey, count }))).toStrictEqual([
          { gateKey: "story", count: 2 },
          { gateKey: "story", count: 1 },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "counts only the coding prompts the person wrote, never injected ones or a split's tail",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const sessionId = createId();
        const story = yield* db.story.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "workspace",
            title: "Digest",
            createdByKind: "agent",
          },
          select: { id: true },
        });
        const prompt = (seq: number, text: string) => ({
          sessionId,
          seq,
          role: "person" as const,
          text,
          observedAt: TUESDAY,
        });

        yield* db.agentCodingSession.create({
          data: {
            id: sessionId,
            organizationId: REINTERSECT_ORG_ID,
            memberId: BRUNO_MEMBER_ID,
            host: "codex",
            hostSessionId: sessionId,
            lastEventAt: TUESDAY,
          },
        });
        yield* db.agentCodingSessionEvent.createMany({
          data: [
            prompt(
              0,
              "This is an app-generated request for a suggested next user message. The user did not write this message.",
            ),
            prompt(
              1,
              '<task-notification>\n<task-id>bv1hvi8ew</task-id>\n<summary>Monitor event: "batch break"</summary>\n</task-notification>',
            ),
            prompt(2, `review this spec ${"x".repeat(CODING_SESSION_SPLIT_CHARS)}`),
            prompt(3, "the rest of the spec that didn't fit in one event"),
            { sessionId, seq: 4, role: "agent", text: "Reviewed.", observedAt: TUESDAY },
            prompt(
              5,
              "<system-reminder>\nYou are operating in a git worktree.\n</system-reminder>\n\nship it",
            ),
          ],
        });
        yield* seedSource({
          storyId: story.id,
          kind: "codingSession",
          sourceKey: codingSessionSourceKey(sessionId),
          columns: { codingSessionId: sessionId },
          gate: BRUNO_GATE,
        });
        yield* refreshStoryActivityDays(story.id);

        expect(
          Array.map(yield* activityRows(story.id), ({ day, gateKey, count }) => ({
            day,
            gateKey,
            count,
          })),
        ).toStrictEqual([
          { day: new Date("2026-10-21T00:00:00.000Z"), gateKey: BRUNO_GATE, count: 2 },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "counts imported people's messages and never an imported bot's",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW);

        const authors = yield* seedImportedAuthors;
        const postId = yield* seedImportedThread({ ...authors, at: MONDAY });
        const story = yield* db.story.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            audienceKind: "workspace",
            title: "Deploys",
            createdByKind: "agent",
          },
          select: { id: true },
        });

        yield* seedSource({
          storyId: story.id,
          kind: "conversation",
          sourceKey: conversationSourceKey(postId),
          columns: { postId },
          gate: null,
        });

        const counted = yield* refreshStoryActivityDays(story.id);
        const rows = yield* activityRows(story.id);

        expect(counted).toStrictEqual({ days: 1, changed: 1, removed: 0 });
        expect(Array.map(rows, ({ day, count }) => ({ day, count }))).toStrictEqual([
          { day: new Date("2026-10-20T00:00:00.000Z"), count: 1 },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
