import { describe, expect, it } from "@effect/vitest";
import { FABIA_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { loadBriefStories } from "./stories.ts";

const NOW = new Date("2026-10-24T12:00:00.000Z");

const DAY_MS = 86_400_000;

const seedPerson = (name: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.person.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        kind: "external",
        name,
        normalizedName: name.toLowerCase(),
      },
      select: { id: true },
    }),
  ).pipe(Effect.map(({ id }) => id));

interface WaitingStorySeed {
  readonly title: string;
  readonly memberIds?: ReadonlyArray<string>;
  readonly personIds: ReadonlyArray<string>;
  readonly probablePersonIds: ReadonlyArray<string>;
  readonly waitingOnLabel?: string;
}

const seedWaitingStory = ({
  title,
  memberIds = [FABIA_MEMBER_ID],
  personIds,
  probablePersonIds,
  waitingOnLabel,
}: WaitingStorySeed) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        title,
        createdByKind: "agent",
        phase: "waiting",
        waitingOnMemberIds: [...memberIds],
        waitingOnPersonIds: [...personIds],
        waitingOnProbablePersonIds: [...probablePersonIds],
        waitingOnLabel,
        lastActivityAt: NOW,
      },
      select: { id: true },
    }),
  ).pipe(Effect.map(({ id }) => id));

describe("loadBriefStories", () => {
  it.effect(
    "names the outside people a story waits on after its members, guesses as probably, and its label only when it names nobody",
    () =>
      Effect.gen(function* () {
        const dana = yield* seedPerson("Dana Scully");
        const eve = yield* seedPerson("Eve Moneypenny");
        const waiting = yield* seedWaitingStory({
          title: "Vendor contract",
          personIds: [dana, eve, "person-gone"],
          probablePersonIds: [eve],
          waitingOnLabel: "the landlord",
        });
        const labelled = yield* seedWaitingStory({
          title: "Office move",
          memberIds: [],
          personIds: [],
          probablePersonIds: [],
          waitingOnLabel: "the landlord",
        });

        const stories = yield* loadBriefStories({
          organizationId: REINTERSECT_ORG_ID,
          nowMs: NOW.getTime(),
        });
        const waitingOn = (storyId: string) =>
          Option.map(
            Array.findFirst(stories, ({ id }) => id === storyId),
            (story) => story.waitingOn,
          );

        expect(Option.map(waitingOn(waiting), (names) => Array.drop(names, 1))).toStrictEqual(
          Option.some(["Dana Scully", "Eve Moneypenny (probably)"]),
        );
        expect(Option.map(waitingOn(waiting), Array.length)).toStrictEqual(Option.some(3));
        expect(waitingOn(labelled)).toStrictEqual(Option.some(["the landlord"]));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "reads every story active in the last 30 days and only the last week of their phase changes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const story = (title: string, daysAgo: number) =>
          Effect.map(
            db.story.create({
              data: {
                organizationId: REINTERSECT_ORG_ID,
                audienceKind: "workspace",
                title,
                createdByKind: "agent",
                lastActivityAt: new Date(NOW.getTime() - daysAgo * DAY_MS),
              },
              select: { id: true },
            }),
            ({ id }) => id,
          );
        const hiring = yield* story("Hiring push", 20);
        const archive = yield* story("Old offsite", 40);

        yield* db.storyPhaseChange.createMany({
          data: [
            {
              storyId: hiring,
              phase: "doing",
              source: "machine",
              at: new Date(NOW.getTime() - 2 * DAY_MS),
            },
            {
              storyId: hiring,
              phase: "discussing",
              source: "machine",
              at: new Date(NOW.getTime() - 12 * DAY_MS),
            },
          ],
        });

        const stories = yield* loadBriefStories({
          organizationId: REINTERSECT_ORG_ID,
          nowMs: NOW.getTime(),
        });
        const loaded = Array.findFirst(stories, ({ id }) => id === hiring);

        expect(Option.isSome(loaded)).toBe(true);
        expect(Array.some(stories, ({ id }) => id === archive)).toBe(false);
        expect(
          Option.map(loaded, ({ phaseChanges }) => Array.map(phaseChanges, ({ to }) => to)),
        ).toStrictEqual(Option.some(["doing"]));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
