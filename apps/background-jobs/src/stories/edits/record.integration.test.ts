import type { StoryHumanEditSession } from "@reintersect/story-doc";
import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AnalyticsTestLayer, PosthogTest } from "@reintersect/effect/test";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { NotificationsTest, NotificationsTestLayer } from "#testFixtures/notifications";
import { storyEditKey } from "./contract.ts";
import { recordStoryEdit } from "./record.ts";
import { storyEditSteerId } from "./steer.ts";

const ENDED_AT = Date.parse("2026-10-24T09:00:10.000Z");

const RecordEditTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  NotificationsTestLayer,
  AnalyticsTestLayer,
  BackgroundJobsTestLayer,
);

const mention = (id: string, label: string): StoryNodeJson => ({
  type: "mention",
  attrs: { id, itemType: "person", text: label },
});

const seedStory = Effect.gen(function* () {
  const db = yield* PrismaService;

  const story = yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      title: "Launch",
      createdByKind: "agent",
    },
    select: { id: true },
  });

  yield* db.storyBlockOrigin.create({
    data: { storyId: story.id, blockId: "b1", createdByKind: "agent", owner: "writer" },
  });

  return story.id;
});

const editOf = (
  storyId: string,
  overrides: Partial<StoryHumanEditSession> = {},
): StoryHumanEditSession => ({
  storyId,
  blockId: "b1",
  memberIds: [BRUNO_MEMBER_ID],
  attribution: "exact",
  sigHash: "sig-1",
  gate: null,
  region: "body",
  startedAt: ENDED_AT - 4000,
  endedAt: ENDED_AT,
  before: paragraph("b1", text("Ship it Friday.")),
  after: paragraph(
    "b1",
    text("Ship it Monday with "),
    mention(FABIA_MEMBER_ID, "Fabia"),
    text(" and "),
    mention(BRUNO_MEMBER_ID, "Bruno"),
    text("."),
  ),
  createdFromScratch: false,
  ...overrides,
});

const steersOf = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySteer.findMany({
      where: { storyId },
      select: { id: true, kind: true, memberId: true, beforeText: true, afterText: true },
    }),
  );

const mentionNotifications = Effect.flatMap(NotificationsTest, ({ getScheduledNotifications }) =>
  Effect.map(getScheduledNotifications, (scheduled) =>
    Array.map(
      Array.filter(scheduled, ({ id }) => id === "story-mention"),
      ({ payload, idempotencyKey, actorId }) => ({ payload, idempotencyKey, actorId }),
    ),
  ),
);

const memoryRequests = Effect.flatMap(BackgroundJobsTest, ({ getScheduledJobs }) =>
  Effect.map(getScheduledJobs, (scheduled) =>
    Array.map(
      Array.filter(scheduled, ({ jobId }) => jobId === "record-story-memory"),
      ({ payload, idempotencyKey }) => ({ payload, idempotencyKey }),
    ),
  ),
);

const editEvents = Effect.flatMap(PosthogTest, ({ getCapturedEvents }) =>
  Effect.map(getCapturedEvents, (events) =>
    Array.filter(events, ({ event }) => event === "story_edit_recorded"),
  ),
);

describe("recordStoryEdit", () => {
  it.effect(
    "writes one edit steer per session even when the job runs twice",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;
        const session = editOf(storyId);

        yield* recordStoryEdit({ session });
        yield* recordStoryEdit({ session });

        const steers = yield* steersOf(storyId);

        expect(steers).toStrictEqual([
          {
            id: storyEditSteerId(storyEditKey(session)),
            kind: "edit",
            memberId: BRUNO_MEMBER_ID,
            beforeText: "Ship it Friday.",
            afterText: "Ship it Monday with @Fabia and @Bruno.",
          },
        ]);
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "tells people newly mentioned in the edit, never the editor",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;
        const session = editOf(storyId);
        const key = storyEditKey(session);

        yield* recordStoryEdit({ session });

        expect(yield* mentionNotifications).toStrictEqual([
          {
            payload: { steerId: storyEditSteerId(key), mentionedMemberId: FABIA_MEMBER_ID },
            idempotencyKey: `${key}:${FABIA_MEMBER_ID}`,
            actorId: BRUNO_MEMBER_ID,
          },
        ]);
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "names nobody when the view window is all that points at the editors",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;
        const session = editOf(storyId, {
          attribution: "viewWindow",
          memberIds: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID],
        });

        yield* recordStoryEdit({ session });

        const [steer] = yield* steersOf(storyId);
        const mentions = yield* mentionNotifications;

        expect(steer?.memberId).toBeNull();
        expect(Array.map(mentions, ({ actorId }) => actorId)).toStrictEqual([undefined]);
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "records the edit for analytics without its text",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;
        const session = editOf(storyId);

        yield* recordStoryEdit({ session });
        yield* recordStoryEdit({ session });

        const events = yield* editEvents;

        expect(Array.map(events, ({ properties }) => properties)).toStrictEqual(
          Array.makeBy(2, () =>
            expect.objectContaining({
              story_id: storyId,
              region: "body",
              block_created: false,
              edited_agent_text: true,
              $insert_id: `story_edit_recorded:${storyEditKey(session)}`,
            }),
          ),
        );
        expect(JSON.stringify(events)).not.toContain("Ship it");
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks for a memory of an edit that changes what the text says",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;
        const session = editOf(storyId);
        const steerId = storyEditSteerId(storyEditKey(session));

        yield* recordStoryEdit({ session });

        expect(yield* memoryRequests).toStrictEqual([
          { payload: { steerId }, idempotencyKey: steerId },
        ]);
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks for no memory when an edit only changes formatting or whitespace",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;

        yield* recordStoryEdit({
          session: editOf(storyId, {
            after: paragraph("b1", text("Ship it "), text("Friday.", { type: "bold" })),
          }),
        });
        yield* recordStoryEdit({
          session: editOf(storyId, {
            endedAt: ENDED_AT + 60_000,
            after: paragraph("b1", text("Ship  it  Friday.  ")),
          }),
        });

        expect(yield* steersOf(storyId)).toHaveLength(2);
        expect(yield* memoryRequests).toStrictEqual([]);
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "asks the memory job to retire the passage's memory when an edit deletes it",
    () =>
      Effect.gen(function* () {
        const storyId = yield* seedStory;
        const session = editOf(storyId, { after: null });
        const steerId = storyEditSteerId(storyEditKey(session));

        yield* recordStoryEdit({ session });

        expect(yield* memoryRequests).toStrictEqual([
          { payload: { steerId }, idempotencyKey: steerId },
        ]);
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "skips an edit to a story that is gone",
    () =>
      Effect.gen(function* () {
        const session = editOf("story-gone");

        yield* recordStoryEdit({ session });

        expect(yield* steersOf("story-gone")).toStrictEqual([]);
        expect(yield* mentionNotifications).toStrictEqual([]);
      }).pipe(Effect.provide(RecordEditTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
