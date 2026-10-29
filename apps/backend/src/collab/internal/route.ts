import type {
  StoryLeakRefusedError,
  StoryNotFoundError,
  StoryOwnerUnavailableError,
  StoryViewStaleError,
} from "#collab/types";
import { timingSafeEqual } from "node:crypto";
import { HttpLayerRouter, HttpServerRequest, HttpServerResponse } from "@effect/platform";
import {
  StoryReadRequestSchema,
  StoryReadResultSchema,
  StoryWriteRequestSchema,
  StoryWriteResultSchema,
} from "@reintersect/story-doc";
import { Effect, Either, Option, Redacted, Schema } from "effect";
import { StoryCollabServiceSecret } from "#collab/config";
import { refuseInternalOnlyOps, type StoryInternalWriteRefusedError } from "#collab/internal/guard";
import { StoryOwnerRouter } from "#collab/ownership/router";

const PRIVATE_HEADERS = { "cache-control": "no-store" };

const StoryPathSchema = Schema.Struct({ id: Schema.NonEmptyString });

type StoryRouteFailure =
  | StoryNotFoundError
  | StoryViewStaleError
  | StoryLeakRefusedError
  | StoryOwnerUnavailableError
  | StoryInternalWriteRefusedError;

type ServiceAccess = "granted" | "denied" | "unconfigured";

interface ServiceRequestOptions<A, I> {
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly body: Schema.Schema<A, I>;
}

interface RespondOptions<A, I, R> {
  readonly result: Schema.Schema<A, I>;
  readonly effect: Effect.Effect<A, StoryRouteFailure, R>;
}

const emptyResponse = (status: number) =>
  HttpServerResponse.empty({ status, headers: PRIVATE_HEADERS });

const bearerMatches = (secret: string, authorization: string | undefined) => {
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(authorization ?? "");

  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

const serviceAccess = (authorization: string | undefined) =>
  StoryCollabServiceSecret.pipe(
    Effect.map((secret) =>
      Option.liftPredicate(Redacted.value(secret), (value) => value.length > 0),
    ),
    Effect.catchTag("ConfigError", () => Effect.succeed(Option.none<string>())),
    Effect.flatMap(
      Option.match({
        onNone: () =>
          Effect.zipRight(
            Effect.logWarning("Story collab internal routes have no service secret"),
            Effect.succeed<ServiceAccess>("unconfigured"),
          ),
        onSome: (secret) =>
          Effect.succeed<ServiceAccess>(
            bearerMatches(secret, authorization) ? "granted" : "denied",
          ),
      }),
    ),
  );

const serviceRequest = Effect.fn("collab.internal.serviceRequest")(function* <A, I>({
  request,
  body,
}: ServiceRequestOptions<A, I>) {
  const access = yield* serviceAccess(request.headers.authorization);

  if (access === "unconfigured") return Either.left(503);
  if (access === "denied") return Either.left(401);

  const input = yield* Effect.all({
    path: HttpLayerRouter.schemaPathParams(StoryPathSchema),
    body: HttpServerRequest.schemaBodyJson(body, { onExcessProperty: "error" }),
  }).pipe(Effect.option);

  return Option.match(input, {
    onNone: () => Either.left(400),
    onSome: ({ path, body: decoded }) => Either.right({ storyId: path.id, body: decoded }),
  });
});

const respond = <A, I, R>({ result, effect }: RespondOptions<A, I, R>) =>
  effect.pipe(
    Effect.flatMap((value) =>
      HttpServerResponse.schemaJson(result)(value, { headers: PRIVATE_HEADERS }).pipe(Effect.orDie),
    ),
    Effect.catchTags({
      StoryNotFoundError: () => Effect.succeed(emptyResponse(404)),
      StoryOwnerUnavailableError: () => Effect.succeed(emptyResponse(503)),
      StoryViewStaleError: () => Effect.succeed(emptyResponse(409)),
      StoryLeakRefusedError: () => Effect.succeed(emptyResponse(409)),
      StoryInternalWriteRefusedError: () => Effect.succeed(emptyResponse(403)),
    }),
  );

export const StoryInternalRoutes = [
  HttpLayerRouter.route(
    "POST",
    "/internal/stories/:id/write",
    Effect.fn("collab.internal.write")(function* (request) {
      const router = yield* StoryOwnerRouter;

      const input = yield* serviceRequest({ request, body: StoryWriteRequestSchema });

      if (Either.isLeft(input)) return emptyResponse(input.left);

      const { storyId, body } = input.right;

      yield* Effect.annotateCurrentSpan({ storyId, ops: body.ops.length });

      return yield* respond({
        result: StoryWriteResultSchema,
        effect: refuseInternalOnlyOps({ storyId, request: body }).pipe(
          Effect.zipRight(router.submitWrite(storyId, { _tag: "SubmitWrite", request: body })),
        ),
      });
    }),
  ),
  HttpLayerRouter.route(
    "POST",
    "/internal/stories/:id/read",
    Effect.fn("collab.internal.read")(function* (request) {
      const router = yield* StoryOwnerRouter;

      const input = yield* serviceRequest({ request, body: StoryReadRequestSchema });

      if (Either.isLeft(input)) return emptyResponse(input.left);

      const { storyId, body } = input.right;

      yield* Effect.annotateCurrentSpan({ storyId });

      return yield* respond({
        result: StoryReadResultSchema,
        effect: router.readStory(storyId, { _tag: "ReadStory", request: body }),
      });
    }),
  ),
];
