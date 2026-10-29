import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { asQueryInternals } from "@reintersect/database/zero/internals";
import {
  circleStoryGate,
  type StoryMomentKind,
  type StorySourceKind,
} from "@reintersect/effect/schema";
import { Array, Effect } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  queryJoins,
  queryRelations,
  runZQL,
  seedStory,
  storySeedMinute,
} from "#__test__/index";
import { STORY_MOMENTS_LIMIT, storyQueries } from "#queries/stories";

type Ctx = typeof BRUNO_CTX;

const SOURCE_KIND_OF: Readonly<Record<StoryMomentKind, StorySourceKind>> = {
  decision: "decision",
  agreed: "conversation",
  call: "call",
};

interface SeedMomentOptions {
  readonly storyId: string;
  readonly minute: number;
  readonly momentKind?: StoryMomentKind | null;
  readonly state?: "active" | "removed";
  readonly teamId?: string;
}

const seedMoment = Effect.fn("test.seedMoment")(function* ({
  storyId,
  minute,
  momentKind = "decision",
  state = "active",
  teamId,
}: SeedMomentOptions) {
  const db = yield* PrismaService;

  return yield* db.storySource.create({
    data: {
      storyId,
      organizationId: REINTERSECT_ORG_ID,
      kind: momentKind === null ? "conversation" : SOURCE_KIND_OF[momentKind],
      sourceKey: createId(),
      assignedBy: "machine",
      assignedRule: "similar",
      state,
      momentKind,
      occurredAt: storySeedMinute(minute),
      lastActivityAt: storySeedMinute(minute),
      ...(teamId === undefined
        ? {}
        : { gateKind: "circle", gateKey: circleStoryGate(teamId), gateTeamId: teamId }),
    },
  });
});

interface MomentsOptions {
  readonly ctx: Ctx;
  readonly storyIds: ReadonlyArray<string>;
  readonly from?: number;
  readonly to?: number;
}

const momentIdsByStory = ({
  ctx,
  storyIds,
  from = storySeedMinute(0).getTime(),
  to = storySeedMinute(60).getTime(),
}: MomentsOptions) =>
  runZQL(storyQueries.timelineMoments.fn({ args: { storyIds, from, to }, ctx })).pipe(
    Effect.map((stories) =>
      Object.fromEntries(
        Array.map(stories, (story) => [story.id, Array.map(story.sources, ({ id }) => id)]),
      ),
    ),
  );

describe("stories.timelineMoments", () => {
  it.effect(
    "reads every listed story's moments in the window, oldest first, in one query",
    Effect.fn(
      function* () {
        const mobile = yield* seedStory();
        const pricing = yield* seedStory();
        const unlisted = yield* seedStory();
        const late = yield* seedMoment({ storyId: mobile.id, minute: 30, momentKind: "call" });
        const early = yield* seedMoment({ storyId: mobile.id, minute: 10 });
        const agreed = yield* seedMoment({
          storyId: pricing.id,
          minute: 20,
          momentKind: "agreed",
        });

        yield* seedMoment({ storyId: mobile.id, minute: 15, momentKind: null });
        yield* seedMoment({ storyId: mobile.id, minute: 16, state: "removed" });
        yield* seedMoment({ storyId: mobile.id, minute: 90 });
        yield* seedMoment({ storyId: unlisted.id, minute: 20 });

        expect(
          yield* momentIdsByStory({ ctx: BRUNO_CTX, storyIds: [mobile.id, pricing.id] }),
        ).toStrictEqual({
          [mobile.id]: [early.id, late.id],
          [pricing.id]: [agreed.id],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "moves the window without the story list changing",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const before = yield* seedMoment({ storyId: story.id, minute: 5 });
        const after = yield* seedMoment({ storyId: story.id, minute: 45 });
        const window = (from: number, to: number) =>
          momentIdsByStory({
            ctx: BRUNO_CTX,
            storyIds: [story.id],
            from: storySeedMinute(from).getTime(),
            to: storySeedMinute(to).getTime(),
          });

        expect(yield* window(0, 30)).toStrictEqual({ [story.id]: [before.id] });
        expect(yield* window(30, 60)).toStrictEqual({ [story.id]: [after.id] });
        expect(yield* window(5, 45)).toStrictEqual({ [story.id]: [before.id, after.id] });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves out a story the caller can't read and every moment gated past them",
    Effect.fn(
      function* () {
        const circleStory = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const story = yield* seedStory();
        const circleMoment = yield* seedMoment({ storyId: circleStory.id, minute: 10 });
        const open = yield* seedMoment({ storyId: story.id, minute: 10 });
        const gated = yield* seedMoment({ storyId: story.id, minute: 20, teamId: BRUNO_TEAM_ID });
        const storyIds = [circleStory.id, story.id];

        expect(yield* momentIdsByStory({ ctx: BRUNO_CTX, storyIds })).toStrictEqual({
          [circleStory.id]: [circleMoment.id],
          [story.id]: [open.id, gated.id],
        });
        expect(yield* momentIdsByStory({ ctx: FABIA_CTX, storyIds })).toStrictEqual({
          [story.id]: [open.id],
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing for an empty story list",
    Effect.fn(
      function* () {
        const story = yield* seedStory();

        yield* seedMoment({ storyId: story.id, minute: 10 });

        expect(yield* momentIdsByStory({ ctx: BRUNO_CTX, storyIds: [] })).toStrictEqual({});
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("stories.timelineMoments shape", () => {
  const query = storyQueries.timelineMoments.fn({
    args: { storyIds: ["story-1", "story-2"], from: 0, to: 1 },
    ctx: BRUNO_CTX,
  });

  it("caps each story's moments rather than the whole read", () => {
    const { ast } = asQueryInternals(query);
    const sources = ast.related?.[0]?.subquery;

    expect(ast.limit).toBeUndefined();
    expect(sources?.limit).toBe(STORY_MOMENTS_LIMIT);
    expect(sources?.orderBy).toStrictEqual([
      ["occurredAt", "asc"],
      ["id", "asc"],
    ]);
  });

  it("relates the sources under each story and drives their gates from the source row", () => {
    const gates = Array.filter(queryJoins(query), ({ path }) =>
      ["story.sources>gateTeam", "story.sources>gateAgentConversation"].includes(path),
    );

    expect(queryRelations(query)).toStrictEqual(["story.sources"]);
    expect(Array.map(gates, ({ flip, scalar }) => ({ flip, scalar }))).toStrictEqual([
      { flip: false, scalar: undefined },
      { flip: false, scalar: undefined },
    ]);
  });
});
