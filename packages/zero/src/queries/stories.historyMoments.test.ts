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
  runZQL,
  seedStory,
  storySeedMinute,
} from "#__test__/index";
import { storyQueries } from "#queries/stories";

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

const seedMoment = Effect.fn("test.seedHistoryMoment")(function* ({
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

interface HistoryMomentsOptions {
  readonly ctx: Ctx;
  readonly storyId: string;
  readonly limit?: number;
  readonly start?: { readonly id: string; readonly occurredAt: number } | null;
}

const historyMomentIds = ({ ctx, storyId, limit = 10, start = null }: HistoryMomentsOptions) =>
  runZQL(
    storyQueries.historyMoments.fn({
      args: { storyId, limit, dir: "backward", start },
      ctx,
    }),
  ).pipe(Effect.map((moments) => Array.map(moments, ({ id }) => id)));

describe("stories.historyMoments", () => {
  it.effect(
    "reads one story's active moments, newest first",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const other = yield* seedStory();
        const early = yield* seedMoment({ storyId: story.id, minute: 10 });
        const late = yield* seedMoment({ storyId: story.id, minute: 30, momentKind: "call" });
        const agreed = yield* seedMoment({
          storyId: story.id,
          minute: 20,
          momentKind: "agreed",
        });

        yield* seedMoment({ storyId: story.id, minute: 15, momentKind: null });
        yield* seedMoment({ storyId: story.id, minute: 16, state: "removed" });
        yield* seedMoment({ storyId: other.id, minute: 25 });

        expect(yield* historyMomentIds({ ctx: BRUNO_CTX, storyId: story.id })).toStrictEqual([
          late.id,
          agreed.id,
          early.id,
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "pages from the newest moments back, past the cursor",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const moments = yield* Effect.forEach(Array.range(1, 5), (minute) =>
          seedMoment({ storyId: story.id, minute }),
        );
        const [first, second, third, fourth, fifth] = moments;

        expect(
          yield* historyMomentIds({ ctx: BRUNO_CTX, storyId: story.id, limit: 2 }),
        ).toStrictEqual([fifth?.id, fourth?.id]);
        expect(
          yield* historyMomentIds({
            ctx: BRUNO_CTX,
            storyId: story.id,
            limit: 10,
            start: { id: fourth?.id ?? "", occurredAt: storySeedMinute(4).getTime() },
          }),
        ).toStrictEqual([third?.id, second?.id, first?.id]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "leaves out moments gated past the caller and stories they can't read",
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

        expect(yield* historyMomentIds({ ctx: BRUNO_CTX, storyId: story.id })).toStrictEqual([
          gated.id,
          open.id,
        ]);
        expect(yield* historyMomentIds({ ctx: FABIA_CTX, storyId: story.id })).toStrictEqual([
          open.id,
        ]);
        expect(yield* historyMomentIds({ ctx: BRUNO_CTX, storyId: circleStory.id })).toStrictEqual([
          circleMoment.id,
        ]);
        expect(yield* historyMomentIds({ ctx: FABIA_CTX, storyId: circleStory.id })).toStrictEqual(
          [],
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("stories.historyMoments shape", () => {
  it("orders newest first and caps the page at the requested limit", () => {
    const { ast } = asQueryInternals(
      storyQueries.historyMoments.fn({
        args: { storyId: "story-1", limit: 6, dir: "backward", start: null },
        ctx: BRUNO_CTX,
      }),
    );

    expect(ast.limit).toBe(6);
    expect(ast.orderBy).toStrictEqual([
      ["occurredAt", "desc"],
      ["id", "desc"],
    ]);
  });
});
