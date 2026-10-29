import type { Schema } from "effect";
import type { StoryCollabReadOptions, StoryCollabWriteOptions } from "#stories/collab/types";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import {
  StoryReadRequestSchema,
  StoryReadResultSchema,
  StoryWriteRequestSchema,
  StoryWriteResultSchema,
} from "@reintersect/story-doc";
import { Config, Duration, Effect, flow, Predicate, Schedule } from "effect";
import {
  StoryCollabDecodeError,
  StoryCollabNotConfiguredError,
  StoryCollabNotFoundError,
  StoryCollabRejectedError,
  StoryCollabUnavailableError,
} from "#stories/collab/errors";
import { storyCollabInternalUrl, storyCollabServiceSecret } from "#stories/config";

const STORY_COLLAB_ATTEMPTS = 3;

const RETRY_IDEMPOTENT_BY_WRITE_ID = Schedule.exponential(Duration.millis(200)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(STORY_COLLAB_ATTEMPTS - 1)),
);

const storyPath = (storyId: string, action: "write" | "read") =>
  `/internal/stories/${encodeURIComponent(storyId)}/${action}`;

interface CallOptions<A, I> {
  readonly client: HttpClient.HttpClient;
  readonly storyId: string;
  readonly request: HttpClientRequest.HttpClientRequest;
  readonly result: Schema.Schema<A, I>;
}

const call = <A, I>({ client, storyId, request, result }: CallOptions<A, I>) =>
  client.execute(request).pipe(
    Effect.catchTags({
      RequestError: (error) =>
        error.reason === "Transport"
          ? Effect.fail(new StoryCollabUnavailableError({ storyId, reason: "transport" }))
          : Effect.die(error),
      ResponseError: () =>
        Effect.fail(new StoryCollabUnavailableError({ storyId, reason: "transport" })),
    }),
    Effect.tap((response) => Effect.annotateCurrentSpan("story.collab.status", response.status)),
    Effect.flatMap(
      HttpClientResponse.matchStatus({
        "2xx": (ok) =>
          HttpClientResponse.schemaBodyJson(result)(ok).pipe(
            Effect.catchTags({
              ParseError: () => Effect.fail(new StoryCollabDecodeError({ storyId })),
              ResponseError: () => Effect.fail(new StoryCollabDecodeError({ storyId })),
            }),
          ),
        404: () => Effect.fail(new StoryCollabNotFoundError({ storyId })),
        503: () =>
          Effect.fail(new StoryCollabUnavailableError({ storyId, reason: "ownerUnavailable" })),
        orElse: ({ status }) => Effect.fail(new StoryCollabRejectedError({ storyId, status })),
      }),
    ),
    Effect.retry({
      schedule: RETRY_IDEMPOTENT_BY_WRITE_ID,
      while: Predicate.isTagged("StoryCollabUnavailableError"),
    }),
  );

export class StoryCollabClient extends Effect.Service<StoryCollabClient>()(
  "@reintersect/background-jobs/stories/StoryCollabClient",
  {
    effect: Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;

      const configuredClient = (storyId: string) =>
        Config.all({ baseUrl: storyCollabInternalUrl, secret: storyCollabServiceSecret }).pipe(
          Effect.map(({ baseUrl, secret }) =>
            http.pipe(
              HttpClient.mapRequest(
                flow(
                  HttpClientRequest.prependUrl(baseUrl),
                  HttpClientRequest.bearerToken(secret),
                  HttpClientRequest.acceptJson,
                ),
              ),
            ),
          ),
          Effect.catchTag("ConfigError", () =>
            Effect.fail(new StoryCollabNotConfiguredError({ storyId })),
          ),
        );

      return {
        write: Effect.fn("stories.collab.write")(function* ({
          storyId,
          request,
        }: StoryCollabWriteOptions) {
          yield* Effect.annotateCurrentSpan({
            "story.id": storyId,
            "story.collab.op_count": request.ops.length,
            "story.collab.write_id": request.origin.writeId,
          });

          const client = yield* configuredClient(storyId);
          const encoded = yield* HttpClientRequest.post(storyPath(storyId, "write")).pipe(
            HttpClientRequest.schemaBodyJson(StoryWriteRequestSchema)(request),
            Effect.orDie,
          );

          return yield* call({ client, storyId, request: encoded, result: StoryWriteResultSchema });
        }),
        read: Effect.fn("stories.collab.read")(function* ({
          storyId,
          request,
        }: StoryCollabReadOptions) {
          yield* Effect.annotateCurrentSpan("story.id", storyId);

          const client = yield* configuredClient(storyId);
          const encoded = yield* HttpClientRequest.post(storyPath(storyId, "read")).pipe(
            HttpClientRequest.schemaBodyJson(StoryReadRequestSchema)(request),
            Effect.orDie,
          );

          return yield* call({ client, storyId, request: encoded, result: StoryReadResultSchema });
        }),
      };
    }),
  },
) {}
