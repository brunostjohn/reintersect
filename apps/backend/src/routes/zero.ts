import { HttpApiBuilder, HttpServerRequest } from "@effect/platform";
import { Api } from "@/api";
import { Effect, Layer } from "effect";
import {
  PaidMiddlewareLive,
  OrgMiddlewareLive,
  CurrentOrgAndMember,
  CurrentPaid,
} from "@/middleware";
import { Zero } from "@/services";

export const ZeroApiLive = HttpApiBuilder.group(Api, "Zero", (handlers) =>
  handlers
    .handle(
      "push",
      Effect.fn("zero.push")(function* ({ urlParams }) {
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
      }),
    )
    .handle(
      "queries",
      Effect.fn("zero.queries")(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { org, member, user } = yield* CurrentOrgAndMember;
        const zero = yield* Zero;

        const json = yield* request.json;

        yield* Effect.annotateCurrentSpan({
          json,
        });

        return yield* zero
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
      }),
    ),
).pipe(Layer.provide(Layer.mergeAll(PaidMiddlewareLive, OrgMiddlewareLive)));
