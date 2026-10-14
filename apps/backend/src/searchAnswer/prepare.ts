import type {
  SearchAnswerSubscriptionRoute,
  SearchAnswerTextOptions,
} from "#searchAnswer/generation";
import {
  resolveSubscriptionRoute,
  subscriptionRoutingEnabled,
} from "@reintersect/background-jobs/memory";
import { Effect, Option, Schema } from "effect";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { searchAnswerRetrieval } from "#searchAnswer/retrieval";

type PreparedSearchAnswer = Pick<SearchAnswerTextOptions, "route" | "sources">;

class SearchAnswerSkipped extends Schema.TaggedError<SearchAnswerSkipped>()("SearchAnswerSkipped", {
  reason: Schema.Literal("routing_off", "extras_off", "no_subscription", "no_sources"),
}) {}

export interface PrepareSearchAnswerOptions {
  readonly memberId: string;
  readonly org: { readonly id: string };
  readonly query: string;
  readonly user: { readonly id: string; readonly email: string };
}

export const prepareSearchAnswer = Effect.fn("search.answer.prepare")(
  ({ memberId, org, query, user }: PrepareSearchAnswerOptions) =>
    subscriptionRoutingEnabled.pipe(
      Effect.filterOrFail(
        (enabled) => enabled,
        () => new SearchAnswerSkipped({ reason: "routing_off" }),
      ),
      Effect.zipRight(
        Effect.all(
          {
            extrasEnabled: memoryExtrasEnabled({ org, user }).pipe(
              Effect.filterOrFail(
                (enabled) => enabled,
                () => new SearchAnswerSkipped({ reason: "extras_off" }),
              ),
            ),
            route: resolveSubscriptionRoute({
              turnModelId: undefined,
              turnProvider: undefined,
              userId: user.id,
            }).pipe(
              Effect.map(({ route }) => route),
              Effect.filterOrFail(
                (route): route is SearchAnswerSubscriptionRoute => route.kind === "subscription",
                () => new SearchAnswerSkipped({ reason: "no_subscription" }),
              ),
            ),
            sources: searchAnswerRetrieval({
              memberId,
              orgId: org.id,
              query,
              userId: user.id,
            }).pipe(
              Effect.filterOrFail(
                ({ facts, passages }) => facts.length > 0 || passages.length > 0,
                () => new SearchAnswerSkipped({ reason: "no_sources" }),
              ),
            ),
          },
          { concurrency: "unbounded" },
        ),
      ),
      Effect.tap(({ sources }) =>
        Effect.annotateCurrentSpan({
          "search.answer.facts": sources.facts.length,
          "search.answer.member_id": memberId,
          "search.answer.passages": sources.passages.length,
          "search.answer.people": sources.people.length,
        }),
      ),
      Effect.map(({ route, sources }) => Option.some<PreparedSearchAnswer>({ route, sources })),
      Effect.catchTag("SearchAnswerSkipped", ({ reason }) =>
        Effect.annotateCurrentSpan("search.answer.skipped", reason).pipe(
          Effect.as(Option.none<PreparedSearchAnswer>()),
        ),
      ),
    ),
);
