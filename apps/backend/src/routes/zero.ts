import { HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { RedisClientService } from "@reintersect/effect/services";
import { externalSpanFromTraceparent } from "@reintersect/effect/utils";
import { Duration, Effect, Layer, Option, pipe, Schema } from "effect";
import fjsh from "fast-json-stable-hash";
import { Api } from "#api";
import { DbError } from "#errors/index";
import {
  CurrentOrgAndMember,
  CurrentPaid,
  OrgMiddlewareLive,
  PaidMiddlewareLive,
} from "#middleware/index";
import { Zero } from "#services/index";

const ZeroPushTraceparent = Schema.Struct({ traceparent: Schema.String });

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
          const originSpan = pipe(
            Schema.decodeUnknownOption(ZeroPushTraceparent)(json),
            Option.flatMap(({ traceparent }) => externalSpanFromTraceparent(traceparent)),
          );

          yield* Effect.annotateCurrentSpan({
            "zero.app_id": urlParams.appID,
            "zero.schema": urlParams.schema,
            "zero.trace_continued": Option.isSome(originSpan),
          });

          const mutate = zero.handleMutateRequest(json, urlParams, {
            memberId: member.id,
            orgId: org.id,
            userId: user.id,
          });

          return yield* Option.match(originSpan, {
            onNone: () => mutate,
            onSome: (span) => Effect.withParentSpan(mutate, span),
          }).pipe(
            Effect.onError((error) =>
              Effect.gen(function* () {
                yield* Effect.logError("Failed to handle mutate request", { cause: error });
                yield* Effect.annotateCurrentSpan({ failed: true });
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

          const jsonHash = yield* Effect.sync(() => fjsh.hash(json, "sha256"));
          yield* Effect.annotateCurrentSpan({ "zero.request_hash": jsonHash });

          const queriesCached = yield* redis
            .get(
              `reintersect::zero::{queries}::v4::${org.id}::${member.id}::${user.id}::${jsonHash}`,
            )
            .pipe(
              Effect.map(Option.fromNullable),
              Effect.mapError(() => new DbError({ message: "Failed to get queries" })),
            );

          if (Option.isSome(queriesCached)) {
            return yield* Effect.sync(() => JSON.parse(queriesCached.value));
          }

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
                  yield* Effect.annotateCurrentSpan({ failed: true });
                }),
              ),
            );

          const newQueriesString = yield* Effect.sync(() => JSON.stringify(newQueries));

          yield* redis.set(
            `reintersect::zero::{queries}::v4::${org.id}::${member.id}::${user.id}::${jsonHash}`,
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
