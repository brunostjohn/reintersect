import type { Prisma } from "@reintersect/database";
import type { StoryPhase } from "@reintersect/effect/schema";
import type { HomeBriefReader } from "#home/types";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { loadHomeBriefEvents } from "#home/briefEvents";
import {
  BRIEF_STORY_CHANGES_LIMIT,
  briefCitationOf,
  loadStoryPhaseEvents,
} from "#home/briefStories";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { seedOutsidePerson } from "#stories/write/waitingTestFixtures";

const WINDOW_START = new Date("2031-01-10T18:00:00.000Z");

const WINDOW_END = new Date("2031-01-11T08:00:00.000Z");

const IN_WINDOW = Date.UTC(2031, 0, 11, 2);

const BEFORE_WINDOW = new Date(Date.UTC(2031, 0, 9, 12));

const minutesIn = (minutes: number) => new Date(IN_WINDOW + minutes * 60_000);

interface ChangeSeed {
  readonly phase: StoryPhase;
  readonly at: Date;
  readonly fromPhase?: StoryPhase;
  readonly why?: string;
  readonly setBy?: string;
}

interface StorySeed {
  readonly id: string;
  readonly changes: ReadonlyArray<ChangeSeed>;
  readonly data?: Partial<Prisma.StoryUncheckedCreateInput>;
}

const seedStory = Effect.fn("test.home.seedStory")(function* ({
  id,
  changes,
  data = {},
}: StorySeed) {
  const db = yield* PrismaService;

  yield* db.story.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title: `Story ${id}`,
      whereStands: `Where ${id} stands.`,
      ...data,
    },
  });
  yield* db.storyPhaseChange.createMany({
    data: Array.map(changes, ({ phase, at, fromPhase, why, setBy }) => ({
      storyId: id,
      phase,
      fromPhase: fromPhase ?? null,
      source: setBy === undefined ? ("machine" as const) : ("person" as const),
      memberId: setBy ?? null,
      why: why ?? null,
      at,
    })),
  });
});

const eventsFor = (reader: HomeBriefReader) =>
  loadStoryPhaseEvents({ reader, startedAt: WINDOW_START, endedAt: WINDOW_END });

const storyIdsFor = (reader: HomeBriefReader) =>
  Effect.map(eventsFor(reader), (events) => Array.map(events, ({ storyId }) => storyId));

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("loadStoryPhaseEvents", () => {
  it.effect(
    "tells each reader the latest status change of every story they can open, newest first",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* seedAccessWorld;
          yield* seedStory({
            id: "shipped",
            data: { title: "Billing migration", participantMemberIds: [AUSTIN_MEMBER_ID] },
            changes: [
              { phase: "doing", fromPhase: "discussing", at: minutesIn(0), why: "Work started." },
              { phase: "done", fromPhase: "doing", at: minutesIn(30), why: "It shipped." },
            ],
          });
          yield* seedStory({
            id: "pricing",
            data: { audienceKind: "circle", audienceTeamId: PRIVATE_CIRCLE_ID },
            changes: [{ phase: "waiting", at: minutesIn(10), setBy: FABIA_MEMBER_ID }],
          });
          yield* seedStory({
            id: "quieted",
            changes: [
              { phase: "doing", at: minutesIn(5) },
              { phase: "quiet", at: minutesIn(20) },
            ],
          });
          yield* seedStory({ id: "earlier", changes: [{ phase: "done", at: BEFORE_WINDOW }] });
          yield* seedStory({
            id: "dismissed",
            data: { dismissedAt: minutesIn(0) },
            changes: [{ phase: "doing", at: minutesIn(15) }],
          });

          const events = yield* eventsFor(BRUNO_CTX);

          expect(Array.map(events, ({ storyId }) => storyId)).toStrictEqual(["shipped", "pricing"]);
          expect(events).toMatchObject([
            {
              _tag: "story",
              title: "Billing migration",
              circleId: null,
              circleName: null,
              at: minutesIn(30).getTime(),
              phase: "done",
              fromPhase: "doing",
              why: "It shipped.",
              actorName: null,
              whereStands: "Where shipped stands.",
              participantIds: [AUSTIN_MEMBER_ID],
              messageCount: 0,
              messageIds: [],
              agentKind: null,
            },
            {
              _tag: "story",
              circleId: PRIVATE_CIRCLE_ID,
              circleName: PRIVATE_CIRCLE_ID,
              phase: "waiting",
              fromPhase: null,
              why: null,
              actorName: "Fabia",
              participantIds: [FABIA_MEMBER_ID],
            },
          ]);
          expect(Array.map(events, briefCitationOf)).toStrictEqual([
            { kind: "story", id: "shipped", messageId: null, circleId: null },
            { kind: "story", id: "pricing", messageId: null, circleId: PRIVATE_CIRCLE_ID },
          ]);
          expect(yield* storyIdsFor(AUSTIN_CTX)).toStrictEqual(["shipped"]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "names who a story that is still waiting waits on, outside people included",
    () =>
      withDbs(
        Effect.gen(function* () {
          const dana = yield* seedOutsidePerson({ name: "Dana Scully" });
          const eve = yield* seedOutsidePerson({ name: "Eve Moneypenny" });
          const waits = {
            waitingOnMemberIds: [FABIA_MEMBER_ID],
            waitingOnPersonIds: [dana, eve],
            waitingOnProbablePersonIds: [eve],
          };

          yield* seedStory({
            id: "vendor",
            data: { phase: "waiting", ...waits },
            changes: [{ phase: "waiting", fromPhase: "doing", at: minutesIn(10) }],
          });
          yield* seedStory({
            id: "moved-on",
            data: { phase: "doing", ...waits },
            changes: [{ phase: "waiting", at: minutesIn(5) }],
          });

          const events = yield* eventsFor(BRUNO_CTX);

          expect(Array.map(events, ({ storyId, waitingOn }) => [storyId, waitingOn])).toStrictEqual(
            [
              ["vendor", ["Fabia Becaus", "Dana Scully", "Eve Moneypenny (probably)"]],
              ["moved-on", []],
            ],
          );
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a handful of the newest changes",
    () =>
      withDbs(
        Effect.gen(function* () {
          const ids = Array.map(Array.range(1, BRIEF_STORY_CHANGES_LIMIT + 2), (n) => `story-${n}`);

          yield* Effect.forEach(ids, (id, index) =>
            seedStory({ id, changes: [{ phase: "doing", at: minutesIn(index) }] }),
          );

          expect(yield* storyIdsFor(BRUNO_CTX)).toStrictEqual(
            Array.take(Array.reverse(ids), BRIEF_STORY_CHANGES_LIMIT),
          );
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "joins the brief's other events",
    () =>
      withDbs(
        Effect.gen(function* () {
          yield* seedStory({ id: "joined", changes: [{ phase: "done", at: minutesIn(0) }] });

          const events = yield* loadHomeBriefEvents({
            reader: BRUNO_CTX,
            startedAt: WINDOW_START,
            endedAt: WINDOW_END,
          });

          expect(Array.filter(events, ({ _tag }) => _tag === "story")).toMatchObject([
            { storyId: "joined", phase: "done" },
          ]);
        }),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});
