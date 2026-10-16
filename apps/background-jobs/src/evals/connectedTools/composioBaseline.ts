import type { ComposioBaseline, EvalQuery } from "./fixtures";
import { Composio } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";

const BASELINE_USER_ID = "reintersect-connected-tools-eval";

const BASELINE_CONCURRENCY = 4;

const searchText = (query: EvalQuery) =>
  Option.match(Option.fromNullable(query.knownFields), {
    onNone: () => query.useCase,
    onSome: (knownFields) => `${query.useCase} (${knownFields})`,
  });

export const composioBaselines = Effect.fn("evals.connectedTools.composioBaselines")(function* (
  queries: ReadonlyArray<EvalQuery>,
) {
  const composio = yield* Composio;

  const session = yield* composio.create(BASELINE_USER_ID, {
    manageConnections: false,
    sandbox: { enable: false },
  });

  return yield* Effect.forEach(
    queries,
    (query) =>
      session.search({ query: searchText(query) }).pipe(
        Effect.map((response) =>
          Option.map(
            Array.head(response.results),
            (result): ComposioBaseline => ({
              primary: result.primaryToolSlugs,
              related: result.relatedToolSlugs,
            }),
          ),
        ),
        Effect.catchAll((cause) =>
          Effect.logWarning("Composio baseline search failed", { cause, id: query.id }).pipe(
            Effect.as(Option.none<ComposioBaseline>()),
          ),
        ),
        Effect.map((baseline) => [query.id, baseline] as const),
      ),
    { concurrency: BASELINE_CONCURRENCY },
  ).pipe(Effect.map((entries) => new Map(entries)));
});
