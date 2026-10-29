import type { GateCheckState, RequestRegateOptions } from "./types.ts";
import { Array, Effect, Option, pipe, Record } from "effect";
import { tryRedis } from "#lib/notifications/redis";
import { StoryScheduling } from "#stories/scheduling";
import { checkStoryCoverage } from "./coverageCheck.ts";
import { narrowedSources } from "./narrow.ts";
import { scopeKey } from "./requests.ts";
import { scopeOfEntity, sourcesPage } from "./sources.ts";

export const STORY_GATE_CHECK_PAGE_SIZE = 500;

export const STORY_GATE_CHECK_PAGES_PER_RUN = 40;

const GATE_CHECK_CURSOR_KEY = "reintersect::stories::source-gates::cursor";

const requestKeyOf = ({ organizationId, scope }: RequestRegateOptions) =>
  `${organizationId}\u0000${scopeKey(scope)}`;

const checkPage = Effect.fn("stories.regate.checkPage")(function* (state: GateCheckState) {
  const scheduling = yield* StoryScheduling;

  const page = yield* sourcesPage(state.after, STORY_GATE_CHECK_PAGE_SIZE);
  const narrowed = yield* Effect.forEach(
    Record.toEntries(Array.groupBy(page.sources, ({ organizationId }) => organizationId)),
    ([organizationId, sources]) => narrowedSources({ organizationId, sources }),
  );
  const mismatched = Array.flatten(narrowed);
  const requests = pipe(
    mismatched,
    Array.map(
      ({ organizationId, entity }): RequestRegateOptions => ({
        organizationId,
        scope: scopeOfEntity(entity),
      }),
    ),
    Array.dedupeWith((left, right) => requestKeyOf(left) === requestKeyOf(right)),
  );

  yield* Effect.forEach(requests, (request) => scheduling.requestRegate(request), {
    discard: true,
  });

  const next: GateCheckState = {
    after: Option.orElse(page.last, () => state.after),
    pages: state.pages + 1,
    mismatched: state.mismatched + mismatched.length,
    done: !page.full,
  };

  return next;
});

const loadCursor = Effect.map(
  tryRedis((client) => client.get(GATE_CHECK_CURSOR_KEY)),
  Option.fromNullable,
);

const saveCursor = (after: Option.Option<string>) =>
  Option.match(after, {
    onNone: () => tryRedis((client) => client.del(GATE_CHECK_CURSOR_KEY)),
    onSome: (id) => tryRedis((client) => client.set(GATE_CHECK_CURSOR_KEY, id)),
  });

export const checkStorySourceGates = Effect.gen(function* () {
  const start: GateCheckState = {
    after: yield* loadCursor,
    pages: 0,
    mismatched: 0,
    done: false,
  };
  const checked = yield* Effect.iterate(start, {
    while: ({ pages, done }) => !done && pages < STORY_GATE_CHECK_PAGES_PER_RUN,
    body: checkPage,
  });

  yield* saveCursor(checked.done ? Option.none() : checked.after);
  yield* Effect.annotateCurrentSpan({
    "stories.regate.check_pages": checked.pages,
    "stories.regate.check_mismatched": checked.mismatched,
    "stories.regate.check_wrapped": checked.done,
  });
  yield* checkStoryCoverage;
});
