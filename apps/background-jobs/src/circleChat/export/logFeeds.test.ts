import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { circleStatusRecords } from "./circleStatusFeed.ts";
import { circleTaskRecords } from "./circleTaskFeed.ts";
import { loadFeedContext } from "./context.ts";
import { messageActRecords } from "./messageActFeed.ts";
import { messageUpdateRecords } from "./messageUpdateFeed.ts";
import { proactiveRecords } from "./proactiveFeed.ts";
import { personKey } from "./pseudonymise.ts";
import {
  DAY_NOON,
  EXPORT_SECRET,
  exportScopeFor,
  pageIds,
  seedExportFixtures,
} from "./testFixtures.ts";

const testLayer = createAllDbsLayer({ seed: true });

const LATER = new Date(DAY_NOON.getTime() + 60 * 60_000);

const person = (id: string) =>
  personKey({ secret: EXPORT_SECRET, organizationId: REINTERSECT_ORG_ID, id });

const context = loadFeedContext({ scope: exportScopeFor(), secret: EXPORT_SECRET });

const TASK_BASE = {
  teamId: ALL_HANDS_TEAM_ID,
  task: "consolidate" as const,
  role: "primary" as const,
  pass: "consolidate",
  requestKey: "consolidate-2026-10-08",
  provider: "openrouter",
  pipeline: "frontier",
  promptName: "circle_consolidate",
  promptVersion: "test",
  rulesVersion: "test",
  contractVersion: "test",
  privacy: true,
  outcome: "logged" as const,
  createdAt: DAY_NOON,
};

const seedLogFeeds = Effect.gen(function* () {
  const db = yield* PrismaService;

  const fixtures = yield* seedExportFixtures;

  yield* db.messageActLog.create({
    data: {
      id: "act-native",
      teamId: ALL_HANDS_TEAM_ID,
      messageId: fixtures.native,
      rulesVersion: "rules-1",
      path: "status",
      acts: ["ask"],
      addressedTo: [FABIA_MEMBER_ID],
      createdAt: DAY_NOON,
      updatedAt: DAY_NOON,
    },
  });
  yield* db.teamMessageBoardPostComment.update({
    where: { id: fixtures.native },
    data: { editedAt: LATER, content: textDocument("Fabia, ship it Friday") },
  });
  yield* db.teamMessageBoardPostCommentReaction.create({
    data: {
      id: "reaction-added",
      commentId: fixtures.native,
      actorId: BRUNO_MEMBER_ID,
      emoji: "👍",
      createdAt: LATER,
    },
  });
  yield* db.commentReactionRemoval.create({
    data: {
      id: "reaction-removed",
      teamId: ALL_HANDS_TEAM_ID,
      commentId: fixtures.native,
      reactionId: "reaction-old",
      emoji: "👀",
      reactorMemberId: FABIA_MEMBER_ID,
      removedByMemberId: FABIA_MEMBER_ID,
      source: "person",
      reactedAt: DAY_NOON,
      removedAt: LATER,
    },
  });
  yield* db.circleTaskLog.createMany({
    data: [
      { ...TASK_BASE, id: "task-live", messageIds: [fixtures.native], input: { M1: "Ship it" } },
      {
        ...TASK_BASE,
        id: "task-read-deleted",
        messageIds: [fixtures.native, fixtures.tombstoned],
        aliases: { M1: fixtures.native, M2: fixtures.tombstoned },
        input: { M2: "deleted later" },
        output: { renames: [] },
      },
    ],
  });
  yield* db.proactiveMessage.create({
    data: {
      id: "note-1",
      teamId: ALL_HANDS_TEAM_ID,
      messageId: fixtures.slackAuthor,
      kind: "answerable",
      createdAt: DAY_NOON,
    },
  });
  yield* db.proactiveFeedbackEvent.create({
    data: {
      id: "feedback-1",
      teamId: ALL_HANDS_TEAM_ID,
      proactiveMessageId: "note-1",
      proactiveId: "note-1",
      messageId: fixtures.slackAuthor,
      kind: "answerable",
      memberId: FABIA_MEMBER_ID,
      feedback: "helpful",
      dismissed: false,
      createdAt: LATER,
    },
  });
  yield* db.circleStatus.create({
    data: {
      id: "status-waiting",
      teamId: ALL_HANDS_TEAM_ID,
      phase: "waiting",
      label: "Waiting on Fabia",
      proposedLabel: "Waiting on Fabia Becaus",
      requestKey: "proposals-week-41",
      createdAt: DAY_NOON,
      updatedAt: DAY_NOON,
    },
  });

  return fixtures;
});

describe("structuring export log feeds", () => {
  it.effect("exports act tags with pseudonymised addressees and raw message ids", () =>
    Effect.gen(function* () {
      const fixtures = yield* seedLogFeeds;

      expect(yield* pageIds("message-acts")).toContain("act-native");
      expect(yield* messageActRecords(["act-native"], yield* context)).toMatchObject([
        {
          messageId: fixtures.native,
          path: "status",
          acts: ["ask"],
          addressedTo: [person(FABIA_MEMBER_ID)],
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("exports edits and timed reaction changes as message updates", () =>
    Effect.gen(function* () {
      const fixtures = yield* seedLogFeeds;

      const records = Array.filter(
        yield* messageUpdateRecords(yield* pageIds("message-updates"), yield* context),
        ({ messageId }) => messageId === fixtures.native,
      );

      expect(Array.map(records, ({ kind }) => kind).sort()).toEqual(
        ["edited", "reaction_added", "reaction_removed"].sort(),
      );
      expect(records).toContainEqual(
        expect.objectContaining({
          kind: "reaction_removed",
          messageId: fixtures.native,
          emoji: "👀",
          actorId: person(FABIA_MEMBER_ID),
          at: LATER.toISOString(),
        }),
      );
      expect(JSON.stringify(records)).not.toContain("Fabia");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("withholds a circle task's payloads when it read a deleted message by alias", () =>
    Effect.gen(function* () {
      yield* seedLogFeeds;

      expect(yield* pageIds("circle-tasks")).toEqual(
        expect.arrayContaining(["task-live", "task-read-deleted"]),
      );
      expect(
        yield* circleTaskRecords(["task-live", "task-read-deleted"], yield* context),
      ).toMatchObject([
        { id: "task-live", input: { M1: "Ship it" }, redacted: false },
        { id: "task-read-deleted", input: null, output: null, redacted: true },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("exports proactive notes, their feedback and circle statuses", () =>
    Effect.gen(function* () {
      yield* seedLogFeeds;

      const feedContext = yield* context;
      const proactive = yield* proactiveRecords(["p:note-1", "f:feedback-1"], feedContext);

      expect(yield* pageIds("proactive")).toEqual(
        expect.arrayContaining(["p:note-1", "f:feedback-1"]),
      );
      const [status] = yield* circleStatusRecords(["status-waiting"], feedContext);

      expect(proactive).toMatchObject([
        { id: "p:note-1", event: "spoken", kind: "answerable" },
        {
          id: "f:feedback-1",
          event: "feedback",
          memberId: person(FABIA_MEMBER_ID),
          feedback: "helpful",
        },
      ]);
      expect(status).toMatchObject({ phase: "waiting", requestKey: "proposals-week-41" });
      expect(status?.label).toMatch(/^Waiting on Person \d+$/u);
      expect(JSON.stringify(status)).not.toContain("Fabia");
    }).pipe(Effect.provide(testLayer)),
  );
});
