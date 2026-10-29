import type { StoryGate, StoryRevisionReason } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import { circleStoryGate } from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL, sandboxBrunoCtx } from "#__test__/index";
import { gateColumns } from "#helpers/story";
import { STORY_UNREAD_LIMIT, storyUnreadCount } from "#helpers/storyRead";
import { storyQueries } from "#queries/stories";

type Ctx = typeof BRUNO_CTX;

const BASE_TIME = Date.UTC(2026, 9, 1, 9);

const LIST_TOP = { dir: "backward", limit: 50, start: null } as const;

const minuteAt = (minute: number) => new Date(BASE_TIME + minute * 60_000);

const msAt = (minute: number) => minuteAt(minute).getTime();

const timesOf = (rows: ReadonlyArray<{ readonly at: number }> | undefined) =>
  Array.map(rows ?? [], ({ at }) => at);

interface SeedStoryOptions {
  readonly minute: number;
  readonly audienceKind?: "workspace" | "circle";
  readonly audienceTeamId?: string;
  readonly dismissedAt?: Date;
  readonly readThroughAt?: Date;
}

const seedStory = Effect.fn("test.seedUnreadStory")(function* ({
  minute,
  audienceKind = "workspace",
  ...story
}: SeedStoryOptions) {
  const db = yield* PrismaService;

  return yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind,
      createdByKind: "agent",
      title: `Story ${minute}`,
      createdAt: minuteAt(minute),
      lastActivityAt: minuteAt(minute),
      ...story,
    },
  });
});

interface SeedRevisionOptions {
  readonly storyId: string;
  readonly minute: number;
  readonly gate?: StoryGate | null;
  readonly reason?: StoryRevisionReason;
  readonly summary?: string;
}

const seedRevision = Effect.fn("test.seedUnreadRevision")(function* ({
  storyId,
  minute,
  gate = null,
  reason = "scheduled",
  summary = "Updated where it stands",
}: SeedRevisionOptions) {
  const db = yield* PrismaService;

  return yield* db.storyRevision.create({
    data: {
      storyId,
      actorKind: "agent",
      reason,
      summary,
      at: minuteAt(minute),
      ...gateColumns(gate),
    },
  });
});

interface SeedPhaseChangeOptions {
  readonly storyId: string;
  readonly minute: number;
  readonly memberId: string | null;
}

const seedPhaseChange = Effect.fn("test.seedUnreadPhaseChange")(function* ({
  storyId,
  minute,
  memberId,
}: SeedPhaseChangeOptions) {
  const db = yield* PrismaService;

  return yield* db.storyPhaseChange.create({
    data: {
      storyId,
      phase: "doing",
      fromPhase: "discussing",
      source: memberId === null ? "machine" : "person",
      memberId,
      at: minuteAt(minute),
    },
  });
});

interface SeedReadOptions {
  readonly storyId: string;
  readonly memberId: string;
  readonly minute: number;
}

const seedRead = ({ storyId, memberId, minute }: SeedReadOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberStoryRead.create({ data: { storyId, memberId, readAt: minuteAt(minute) } }),
  );

const unreadRows = (ctx: Ctx) => runZQL(storyQueries.unreadCount.fn({ args: undefined, ctx }));

const readerOf = (ctx: Ctx) => runZQL(storyQueries.reader.fn({ args: undefined, ctx }));

describe("stories.unreadCount", () => {
  it.effect(
    "carries each story's newest history revision the reader passes, their own mark and others' latest phase change",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({ minute: 0 });

        yield* seedRevision({ storyId: story.id, minute: 1 });
        yield* seedRevision({ storyId: story.id, minute: 3, gate: circleStoryGate(BRUNO_TEAM_ID) });
        yield* seedRevision({ storyId: story.id, minute: 4, reason: "agentPrompt" });
        yield* seedRevision({ storyId: story.id, minute: 5, summary: "" });
        yield* seedPhaseChange({ storyId: story.id, minute: 2, memberId: null });
        yield* seedPhaseChange({ storyId: story.id, minute: 6, memberId: BRUNO_MEMBER_ID });
        yield* seedRead({ storyId: story.id, memberId: BRUNO_MEMBER_ID, minute: 2 });
        yield* seedRead({ storyId: story.id, memberId: FABIA_MEMBER_ID, minute: 1 });

        const [bruno] = yield* unreadRows(BRUNO_CTX);
        const [fabia] = yield* unreadRows(FABIA_CTX);

        expect(timesOf(bruno?.revisions)).toEqual([msAt(3)]);
        expect(bruno?.memberReads).toMatchObject({ memberId: BRUNO_MEMBER_ID, readAt: msAt(2) });
        expect(timesOf(bruno?.phaseChanges)).toEqual([msAt(2)]);
        expect(timesOf(fabia?.revisions)).toEqual([msAt(1)]);
        expect(fabia?.memberReads).toMatchObject({ memberId: FABIA_MEMBER_ID, readAt: msAt(1) });
        expect(timesOf(fabia?.phaseChanges)).toEqual([msAt(6)]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists live stories the reader can open, most recently active first",
    () =>
      Effect.gen(function* () {
        const older = yield* seedStory({ minute: 0 });
        const circle = yield* seedStory({
          minute: 1,
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const newer = yield* seedStory({ minute: 2 });

        yield* seedStory({ minute: 3, dismissedAt: minuteAt(3) });

        const outsider = yield* sandboxBrunoCtx;

        expect(Array.map(yield* unreadRows(BRUNO_CTX), ({ id }) => id)).toEqual([
          newer.id,
          circle.id,
          older.id,
        ]);
        expect(Array.map(yield* unreadRows(FABIA_CTX), ({ id }) => id)).toEqual([
          newer.id,
          older.id,
        ]);
        expect(yield* unreadRows(outsider)).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it("stops at STORY_UNREAD_LIMIT stories", () => {
    expect(
      asQueryInternals(storyQueries.unreadCount.fn({ args: undefined, ctx: BRUNO_CTX })).ast.limit,
    ).toBe(STORY_UNREAD_LIMIT);
  });

  it.effect(
    "counts what changed since each reader last opened a story or joined, and what's new since a first-day seed",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.member.update({
          where: { id: FABIA_MEMBER_ID },
          data: { createdAt: minuteAt(10) },
        });

        const beforeJoin = yield* seedStory({ minute: 0 });
        const afterJoin = yield* seedStory({ minute: 1 });
        const opened = yield* seedStory({ minute: 2 });
        const reopened = yield* seedStory({ minute: 3 });
        const seeded = yield* seedStory({ minute: 11, readThroughAt: minuteAt(12) });
        const seededThenChanged = yield* seedStory({ minute: 12, readThroughAt: minuteAt(13) });
        const privateChange = yield* seedStory({ minute: 4 });

        yield* seedRevision({ storyId: beforeJoin.id, minute: 5 });
        yield* seedRevision({ storyId: afterJoin.id, minute: 20 });
        yield* seedRevision({ storyId: opened.id, minute: 20 });
        yield* seedRead({ storyId: opened.id, memberId: FABIA_MEMBER_ID, minute: 21 });
        yield* seedRead({ storyId: reopened.id, memberId: FABIA_MEMBER_ID, minute: 21 });
        yield* seedPhaseChange({ storyId: reopened.id, minute: 22, memberId: BRUNO_MEMBER_ID });
        yield* seedRevision({ storyId: seeded.id, minute: 12 });
        yield* seedRevision({ storyId: seededThenChanged.id, minute: 13 });
        yield* seedRevision({ storyId: seededThenChanged.id, minute: 30 });
        yield* seedRevision({
          storyId: privateChange.id,
          minute: 30,
          gate: circleStoryGate(BRUNO_TEAM_ID),
        });

        const fabia = yield* readerOf(FABIA_CTX);

        expect(fabia?.id).toBe(FABIA_MEMBER_ID);
        expect(
          storyUnreadCount({
            stories: yield* unreadRows(FABIA_CTX),
            reader: { memberId: FABIA_MEMBER_ID, joinedAt: fabia?.createdAt ?? 0 },
          }),
        ).toBe(3);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("stories.readState", () => {
  it.effect(
    "reads one story's signals for a reader who can open it and nothing for anyone else",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({
          minute: 0,
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });

        yield* seedRevision({ storyId: story.id, minute: 1 });
        yield* seedRead({ storyId: story.id, memberId: BRUNO_MEMBER_ID, minute: 2 });

        const bruno = yield* runZQL(
          storyQueries.readState.fn({ args: { storyId: story.id }, ctx: BRUNO_CTX }),
        );

        expect(bruno?.memberReads?.readAt).toBe(msAt(2));
        expect(timesOf(bruno?.revisions)).toEqual([msAt(1)]);
        expect(
          yield* runZQL(storyQueries.readState.fn({ args: { storyId: story.id }, ctx: FABIA_CTX })),
        ).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("stories.page read signals", () => {
  it.effect(
    "gives each list row the reader's own mark and newest readable revision for its unread dot",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({ minute: 0 });

        yield* seedRevision({ storyId: story.id, minute: 1 });
        yield* seedRevision({ storyId: story.id, minute: 2, gate: circleStoryGate(BRUNO_TEAM_ID) });
        yield* seedRead({ storyId: story.id, memberId: BRUNO_MEMBER_ID, minute: 3 });

        const [bruno] = yield* runZQL(storyQueries.page.fn({ args: LIST_TOP, ctx: BRUNO_CTX }));
        const [fabia] = yield* runZQL(storyQueries.page.fn({ args: LIST_TOP, ctx: FABIA_CTX }));

        expect(bruno?.memberReads?.readAt).toBe(msAt(3));
        expect(timesOf(bruno?.revisions)).toEqual([msAt(2)]);
        expect(fabia?.memberReads).toBeNull();
        expect(timesOf(fabia?.revisions)).toEqual([msAt(1)]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
