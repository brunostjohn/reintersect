import type { Prisma } from "@reintersect/database";
import type { CoverageCheckState } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { tryRedis } from "#lib/notifications/redis";
import { filterCovered } from "#stories/access/covers";
import { audienceOf } from "#stories/assign/candidates";
import { StoryScheduling } from "#stories/scheduling";
import { storyRowGate } from "#stories/write/passes";

export const STORY_COVERAGE_CHECK_PAGE_SIZE = 200;

export const STORY_COVERAGE_CHECK_PAGES_PER_RUN = 20;

const STORY_COVERAGE_CHECK_CONCURRENCY = 4;

const COVERAGE_CHECK_CURSOR_KEY = "reintersect::stories::coverage::cursor";

const COVERAGE_STORY_SELECT = {
  id: true,
  organizationId: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  sources: { where: { state: "active" }, select: { gateKey: true } },
} satisfies Prisma.StorySelect;

type CoverageStoryRow = Prisma.StoryGetPayload<{ select: typeof COVERAGE_STORY_SELECT }>;

const storyHasUncoveredSources = (story: CoverageStoryRow) => {
  const gates = Array.dedupe(
    Array.filterMap(story.sources, ({ gateKey }) => storyRowGate(gateKey)),
  );

  return Option.match(audienceOf(story), {
    onNone: () => Effect.succeed(false),
    onSome: (audience) =>
      Effect.map(
        filterCovered({
          organizationId: story.organizationId,
          audience,
          gates: Array.map(gates, Option.fromNullable),
        }),
        (covered) => covered.length < gates.length,
      ),
  });
};

const coveragePage = Effect.fn("stories.regate.coveragePage")(function* (
  state: CoverageCheckState,
) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const stories = yield* db.story.findMany({
    where: {
      audienceKind: { not: "workspace" },
      mergedIntoStoryId: null,
      ...Option.match(state.after, { onNone: () => ({}), onSome: (id) => ({ id: { gt: id } }) }),
    },
    orderBy: { id: "asc" },
    take: STORY_COVERAGE_CHECK_PAGE_SIZE,
    select: COVERAGE_STORY_SELECT,
  });
  const uncovered = yield* Effect.filter(stories, storyHasUncoveredSources, {
    concurrency: STORY_COVERAGE_CHECK_CONCURRENCY,
  });

  yield* Effect.forEach(
    uncovered,
    ({ id, organizationId }) =>
      scheduling.requestRegate({ organizationId, scope: { _tag: "story", storyId: id } }),
    { discard: true },
  );

  const next: CoverageCheckState = {
    after: Option.orElse(
      Option.map(Array.last(stories), ({ id }) => id),
      () => state.after,
    ),
    pages: state.pages + 1,
    uncovered: state.uncovered + uncovered.length,
    done: stories.length < STORY_COVERAGE_CHECK_PAGE_SIZE,
  };

  return next;
});

const loadCursor = Effect.map(
  tryRedis((client) => client.get(COVERAGE_CHECK_CURSOR_KEY)),
  Option.fromNullable,
);

const saveCursor = (after: Option.Option<string>) =>
  Option.match(after, {
    onNone: () => tryRedis((client) => client.del(COVERAGE_CHECK_CURSOR_KEY)),
    onSome: (id) => tryRedis((client) => client.set(COVERAGE_CHECK_CURSOR_KEY, id)),
  });

export const checkStoryCoverage = Effect.gen(function* () {
  const start: CoverageCheckState = {
    after: yield* loadCursor,
    pages: 0,
    uncovered: 0,
    done: false,
  };
  const checked = yield* Effect.iterate(start, {
    while: ({ pages, done }) => !done && pages < STORY_COVERAGE_CHECK_PAGES_PER_RUN,
    body: coveragePage,
  });

  yield* saveCursor(checked.done ? Option.none() : checked.after);
  yield* Effect.annotateCurrentSpan({
    "stories.regate.coverage_pages": checked.pages,
    "stories.regate.coverage_uncovered": checked.uncovered,
    "stories.regate.coverage_wrapped": checked.done,
  });
});
