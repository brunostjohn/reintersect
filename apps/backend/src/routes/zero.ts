import { HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { Duration, Effect, Layer } from "effect";
import { Api } from "@/api";
import {
  CurrentOrgAndMember,
  CurrentPaid,
  OrgMiddlewareLive,
  PaidMiddlewareLive,
} from "@/middleware";
import { RedisClientService, Zero } from "@/services";

export const ZeroApiLive = HttpApiBuilder.group(Api, "Zero", (handlers) =>
  handlers
    .handle(
      "push",
      Effect.fn("zero.push")(
        function* ({ urlParams }) {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const zero = yield* Zero;
          const { org, member, user } = yield* CurrentPaid;

          const json = yield* request.json;

          yield* Effect.annotateCurrentSpan({
            json,
            urlParams,
          });

          return yield* zero
            .handleMutateRequest(json, urlParams, {
              memberId: member.id,
              orgId: org.id,
              userId: user.id,
            })
            .pipe(
              Effect.onError((error) =>
                Effect.gen(function* () {
                  yield* Effect.logError("Failed to handle mutate request", { cause: error });
                  yield* Effect.annotateCurrentSpan({ error: error, failed: true });
                }),
              ),
            );
        },
        Effect.onError((e) => Effect.logError("Failed to handle /zero/push", { cause: e })),
      ),
    )
    .handle(
      "queries",
      Effect.fn("zero.queries")(
        function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const { org, member, user } = yield* CurrentOrgAndMember;
          const zero = yield* Zero;
          const redis = yield* RedisClientService;

          const json = yield* request.json;

          yield* Effect.annotateCurrentSpan({
            json,
          });

          // const queries = yield* redis
          //   .get(`reintersect::zero::{queries}::${org.id}::${member.id}::${user.id}`)
          //   .pipe(Effect.map(Option.fromNullable));

          // if (Option.isSome(queries)) {
          //   return yield* Effect.sync(() => JSON.parse(queries.value));
          // }

          const newQueries = yield* zero
            .handleQueryRequest(json, {
              memberId: member.id,
              orgId: org.id,
              userId: user.id,
            })
            .pipe(
              Effect.onError((error) =>
                Effect.gen(function* () {
                  yield* Effect.logError("Failed to handle query request", { cause: error });
                  yield* Effect.annotateCurrentSpan({ error: error, failed: true });
                }),
              ),
            );

          const newQueriesString = yield* Effect.sync(() => JSON.stringify(newQueries));

          yield* redis.set(
            `reintersect::zero::{queries}::${org.id}::${member.id}::${user.id}`,
            newQueriesString,
            {
              expire: Duration.hours(1),
            },
          );

          return newQueries;
        },
        Effect.onError((e) => Effect.logError("Failed to handle /zero/queries", { cause: e })),
      ),
    ),
).pipe(Layer.provide(Layer.mergeAll(PaidMiddlewareLive, OrgMiddlewareLive)));
