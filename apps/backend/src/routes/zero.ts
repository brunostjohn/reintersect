import { HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { buildScopedKey, RedisClientService } from "@reintersect/effect/services/redis";
import { externalSpanFromTraceparent } from "@reintersect/effect/utils";
import {
  Cache,
  Data,
  Duration,
  Effect,
  Equal,
  Exit,
  Hash,
  Layer,
  Option,
  pipe,
  Schema,
} from "effect";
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

const TRANSFORM_REDIS_EXPIRY = Duration.hours(1);
const TRANSFORM_MEMORY_CACHE_CAPACITY = 64;
const TRANSFORM_MEMORY_CACHE_TTL = Duration.seconds(60);

class TransformCacheKey extends Data.Class<{
  readonly body: unknown;
  readonly cacheKey: string;
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}> {
  [Hash.symbol]() {
    return Hash.string(this.cacheKey);
  }

  [Equal.symbol](that: unknown) {
    return that instanceof TransformCacheKey && this.cacheKey === that.cacheKey;
  }
}

export const ZeroApiLive = HttpApiBuilder.group(Api, "Zero", (handlers) =>
  Effect.gen(function* () {
    const zero = yield* Zero;
    const redis = yield* RedisClientService;

    const transformCache = yield* Cache.makeWith({
      capacity: TRANSFORM_MEMORY_CACHE_CAPACITY,
      lookup: ({ body, cacheKey, memberId, orgId, userId }: TransformCacheKey) =>
        Effect.gen(function* () {
          const queriesCached = yield* redis.get(cacheKey).pipe(
            Effect.map(Option.fromNullable),
            Effect.mapError(() => new DbError({ message: "Failed to get queries" })),
          );

          if (Option.isSome(queriesCached)) {
            yield* Effect.annotateCurrentSpan({ "zero.transform_cache": "redis" });
            return queriesCached.value;
          }

          const newQueries = yield* zero.handleQueryRequest(body, { memberId, orgId, userId }).pipe(
            Effect.onError((error) =>
              Effect.gen(function* () {
                yield* Effect.logError("Failed to handle query request", { cause: error });
                yield* Effect.annotateCurrentSpan({ failed: true });
              }),
            ),
          );

          const newQueriesString = yield* Effect.sync(() => JSON.stringify(newQueries));

          yield* redis.set(cacheKey, newQueriesString, { expire: TRANSFORM_REDIS_EXPIRY });
          yield* Effect.annotateCurrentSpan({ "zero.transform_cache": "miss" });

          return newQueriesString;
        }),
      timeToLive: (exit) => (Exit.isSuccess(exit) ? TRANSFORM_MEMORY_CACHE_TTL : Duration.zero),
    });

    return handlers
      .handle(
        "push",
        Effect.fn("zero.push")(
          function* ({ urlParams }) {
            const request = yield* HttpServerRequest.HttpServerRequest;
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

            const json = yield* request.json;

            const jsonHash = yield* Effect.sync(() => fjsh.hash(json, "sha256"));
            yield* Effect.annotateCurrentSpan({ "zero.request_hash": jsonHash });

            const transformKey = new TransformCacheKey({
              body: json,
              cacheKey: `${buildScopedKey("reintersect::zero::{queries}::v5")}::${org.id}::${member.id}::${user.id}::${jsonHash}`,
              memberId: member.id,
              orgId: org.id,
              userId: user.id,
            });

            const memoryCached = yield* transformCache.getOptionComplete(transformKey);

            const transformed = yield* Option.match(memoryCached, {
              onNone: () => transformCache.get(transformKey),
              onSome: (cached) =>
                Effect.as(Effect.annotateCurrentSpan({ "zero.transform_cache": "memory" }), cached),
            });

            return yield* Effect.sync(() => JSON.parse(transformed));
          },
          Effect.onError((e) => Effect.logError("Failed to handle /zero/queries", { cause: e })),
        ),
      );
  }),
).pipe(Layer.provide(Layer.mergeAll(PaidMiddlewareLive, OrgMiddlewareLive)));
