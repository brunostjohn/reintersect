import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { getUserContent } from "@reintersect/background-jobs/ai";
import { PrismaService } from "@reintersect/database";
import { toSSEStream } from "@reintersect/effect";
import { GenericError, InvalidTiptapContentError, NotFoundError } from "@reintersect/effect/errors";
import {
  generationTraceLinks,
  RedisClientService,
  ResumableStreams,
  validateModelSelection,
} from "@reintersect/effect/services";
import {
  containsSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { GENERATION_REQUEST_STALE_MS } from "@reintersect/zero/mutations";
import { UI_MESSAGE_STREAM_HEADERS } from "ai";
import { Clock, Duration, Effect, Layer, Option, Schedule, Schema } from "effect";
import { Api } from "#api";
import { CurrentPaid } from "#client";
import { PaidMiddlewareLive } from "#middleware/index";
import {
  agentConversationAccessibleBy,
  agentConversationWritableBy,
} from "#services/realtimeActivityAccess";

const GENERATION_HANDOFF_TIMEOUT = Duration.seconds(15);
const RESUME_ACK_RETRY_INTERVAL = Duration.millis(100);
const RESUME_ACK_TIMEOUT = Duration.seconds(3);
const PENDING_STREAM_POLL_INTERVAL = Duration.millis(100);

const nothingToResume = HttpServerResponse.empty({ status: 204 });

class StreamStillPendingError extends Schema.TaggedError<StreamStillPendingError>()(
  "StreamStillPendingError",
  {},
) {}

/** Both chat endpoints emit the same UI message stream, so they must announce it identically. */
const SSE_RESPONSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  "X-Accel-Buffering": "no",
  Connection: "keep-alive",
  ...UI_MESSAGE_STREAM_HEADERS,
};

export const ChatApiLive = HttpApiBuilder.group(Api, "Chat", (handlers) =>
  handlers
    .handle(
      "chatPost",
      Effect.fn("chat.route")(function* ({
        payload: {
          id,
          message: newUiMessage,
          modelProvider,
          modelId,
          reasoningEffort,
          streamId = createId(),
          eventId,
          assistantMessageId,
          clientToolResult,
          posthogSessionId,
        },
      }) {
        const { user, member, org } = yield* CurrentPaid;
        const rs = yield* ResumableStreams;
        const { scheduleJob } = yield* BackgroundJobs;
        const redis = yield* RedisClientService;
        const db = yield* PrismaService;

        const resumable = rs.forAI<AgentUIMessage>();

        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": streamId,
          "gen_ai.conversation.id": id,
          "gen_ai.provider.name": modelProvider,
          "gen_ai.request.model": modelId,
        });

        if (containsSystemMetadataSentinel(getUserContent(newUiMessage))) {
          return yield* new InvalidTiptapContentError({
            message: SYSTEM_METADATA_SENTINEL_REJECTION,
          });
        }

        yield* validateModelSelection({
          modelProvider,
          userId: user.id,
          modelId,
          reasoningEffort,
        });

        const chat = yield* db.memberAgentConversation
          .findFirst({
            where: {
              id,
              AND: [
                agentConversationWritableBy({
                  memberId: member.id,
                  orgId: org.id,
                  userId: user.id,
                }),
              ],
            },
            select: { id: true, memberId: true },
          })
          .pipe(
            Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)),
            Effect.andThen(Option.fromNullable),
            Effect.catchTag(
              "NoSuchElementException",
              () => new NotFoundError({ message: "Chat not found" }),
            ),
          );

        const unlockId = createId();

        const oneShot = redis.oneShot(streamId);
        const mutex = redis.synchronizedMutex(id);

        yield* mutex.unsafeLock.pipe(
          Effect.tapError((error) => Effect.logError("Failed to lock mutex", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to lock mutex" })),
        );

        yield* mutex.passLock(unlockId).pipe(
          Effect.onError(() => mutex.unlock.pipe(Effect.ignore)),
          Effect.tapError((error) => Effect.logError("Failed to pass lock", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to pass lock" })),
        );

        const stageAndSchedule = Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;

          const staged = yield* db.memberAgentConversation
            .updateMany({
              where: { id },
              data: {
                generationRequestedAt: new Date(now),
                generationRequestedById: member.id,
                ...(member.id !== chat.memberId && { hasMultipleParticipants: true }),
              },
            })
            .pipe(
              Effect.tapError((error) =>
                Effect.logError("Failed to stage pending generation", error),
              ),
              Effect.mapError(
                () => new GenericError({ message: "Failed to stage pending generation" }),
              ),
            );

          if (staged.count === 0) {
            return yield* new NotFoundError({ message: "Chat not found" });
          }

          yield* db.memberAgentConversationParticipant
            .upsert({
              where: { memberId_conversationId: { memberId: member.id, conversationId: id } },
              create: {
                id: createId(),
                memberId: member.id,
                conversationId: id,
                lastParticipatedAt: new Date(now),
              },
              update: { lastParticipatedAt: new Date(now) },
            })
            .pipe(
              Effect.tapError((error) => Effect.logError("Failed to record participation", error)),
              Effect.mapError(
                () => new GenericError({ message: "Failed to record participation" }),
              ),
            );

          yield* scheduleJob("run-generation", {
            idempotencyKey: streamId,
            payload: {
              memberId: member.id,
              newUiMessage,
              chatId: id,
              modelProvider,
              modelId,
              streamId,
              eventId,
              reasoningEffort,
              unlockId,
              assistantMessageId,
              clientToolResult,
              posthogSessionId,
            },
          }).pipe(
            Effect.tapError((error) => Effect.logError("Failed to schedule job", error)),
            Effect.tapError(() =>
              db.memberAgentConversation
                .updateMany({
                  where: { id, ongoingStreamId: null },
                  data: { generationRequestedAt: null, hasError: true },
                })
                .pipe(Effect.ignore),
            ),
            Effect.mapError(() => new GenericError({ message: "Failed to schedule job" })),
          );
        });

        yield* stageAndSchedule.pipe(
          Effect.onError(() =>
            redis.synchronizedMutex(id, { unlockId }).unlock.pipe(Effect.ignore),
          ),
        );

        yield* Effect.race(
          oneShot.await,
          rs.exists(streamId).pipe(
            Effect.repeat({
              schedule: Schedule.spaced(PENDING_STREAM_POLL_INTERVAL),
              until: Option.isSome,
            }),
          ),
        ).pipe(
          Effect.timeout(GENERATION_HANDOFF_TIMEOUT),
          Effect.tapError((error) => Effect.logError("Failed to await one shot", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to await one shot" })),
        );

        const postLinks = yield* generationTraceLinks(streamId);

        yield* Effect.linkSpanCurrent(postLinks);
        yield* Effect.annotateCurrentSpan({ "chat.trace_continued": postLinks.length > 0 });

        return yield* resumable.get(streamId).pipe(
          Effect.retry({
            schedule: Schedule.spaced(Duration.millis(50)),
            while: (error) => error._tag !== "ResumableStreamsStreamAlreadyDoneError",
          }),
          Effect.timeout(Duration.seconds(8)),
          Effect.map((stream) =>
            HttpServerResponse.stream(toSSEStream(stream), {
              contentType: "text/event-stream",
              headers: SSE_RESPONSE_HEADERS,
            }),
          ),
          Effect.catchTag("ResumableStreamsStreamAlreadyDoneError", () =>
            Effect.succeed(nothingToResume),
          ),
          Effect.tapError((error) => Effect.logError("Failed to get stream", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to get stream" })),
        );
      }),
    )
    .handle(
      "chatStream",
      Effect.fn("chat.stream.route")(function* ({ path: { id }, urlParams: { wait } }) {
        const db = yield* PrismaService;
        const { member, org, user } = yield* CurrentPaid;
        const rs = yield* ResumableStreams;

        const resumable = rs.forAI<AgentUIMessage>();

        yield* Effect.annotateCurrentSpan({ "gen_ai.conversation.id": id });

        const readStreamState = Effect.gen(function* () {
          const chat = yield* db.memberAgentConversation
            .findUniqueOrThrow({
              where: {
                id: id,
                AND: [
                  agentConversationAccessibleBy({
                    memberId: member.id,
                    orgId: org.id,
                    userId: user.id,
                  }),
                ],
              },
            })
            .pipe(
              Effect.catchTags({
                PrismaRecordNotFoundError: () => new NotFoundError({ message: "Chat not found" }),
                PrismaConnectionError: (error) => Effect.die(error),
              }),
            );
          const now = yield* Clock.currentTimeMillis;

          return {
            streamId: Option.fromNullable(chat.ongoingStreamId),
            isPending:
              chat.generationRequestedAt !== null &&
              now - chat.generationRequestedAt.getTime() < GENERATION_REQUEST_STALE_MS,
          };
        });

        const noStream = { streamId: Option.none<string>(), isPending: false };
        const state = yield* wait === undefined
          ? readStreamState
          : readStreamState.pipe(
              Effect.filterOrFail(
                ({ streamId, isPending }) => Option.isSome(streamId) || !isPending,
                () => new StreamStillPendingError(),
              ),
              Effect.retry({
                schedule: Schedule.spaced(PENDING_STREAM_POLL_INTERVAL),
                while: (error) => error._tag === "StreamStillPendingError",
              }),
              Effect.timeout(GENERATION_HANDOFF_TIMEOUT),
              Effect.catchTags({
                StreamStillPendingError: () => Effect.succeed(noStream),
                TimeoutException: () => Effect.succeed(noStream),
              }),
            );

        if (Option.isNone(state.streamId)) {
          yield* Effect.annotateCurrentSpan({
            "chat.stream_state": state.isPending ? "pending" : "absent",
          });

          return nothingToResume;
        }

        const streamLinks = yield* generationTraceLinks(state.streamId.value);

        yield* Effect.linkSpanCurrent(streamLinks);
        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": state.streamId.value,
          "chat.stream_state": "attached",
          "chat.trace_continued": streamLinks.length > 0,
        });

        return yield* resumable.get(state.streamId.value).pipe(
          Effect.retry({
            schedule: Schedule.spaced(RESUME_ACK_RETRY_INTERVAL),
            while: (error) => error._tag === "ResumableStreamsError",
          }),
          Effect.timeout(RESUME_ACK_TIMEOUT),
          Effect.map((stream) =>
            HttpServerResponse.stream(toSSEStream(stream), {
              contentType: "text/event-stream",
              headers: SSE_RESPONSE_HEADERS,
            }),
          ),
          Effect.catchTags({
            ResumableStreamNotFoundError: () => Effect.succeed(nothingToResume),
            ResumableStreamsStreamAlreadyDoneError: () => Effect.succeed(nothingToResume),
          }),
          Effect.tapError((error) => Effect.logError("Failed to get stream", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to get stream" })),
        );
      }),
    )
    .handle(
      "stopGeneration",
      Effect.fn("chat.stop.route")(function* ({ path: { id } }) {
        const redis = yield* RedisClientService;
        const db = yield* PrismaService;
        const { member, org, user } = yield* CurrentPaid;

        const chat = yield* db.memberAgentConversation
          .findUniqueOrThrow({
            where: {
              id: id,
              AND: [
                agentConversationAccessibleBy({
                  memberId: member.id,
                  orgId: org.id,
                  userId: user.id,
                }),
              ],
            },
          })
          .pipe(
            Effect.catchTags({
              PrismaRecordNotFoundError: () => new NotFoundError({ message: "Chat not found" }),
              PrismaConnectionError: (error) => Effect.die(error),
            }),
          );

        if (!chat.ongoingStreamId) {
          return yield* new GenericError({ message: "Chat is not in progress" });
        }

        const stopLinks = yield* generationTraceLinks(chat.ongoingStreamId);

        yield* Effect.linkSpanCurrent(stopLinks);
        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": chat.ongoingStreamId,
          "chat.trace_continued": stopLinks.length > 0,
          "gen_ai.conversation.id": id,
        });

        const interrupt = redis.synchronizedFiberInterrupt(chat.ongoingStreamId);

        yield* interrupt.interrupt.pipe(
          Effect.tapError((error) => Effect.logError("Failed to interrupt fiber", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to interrupt fiber" })),
        );

        return yield* HttpServerResponse.empty();
      }),
    ),
).pipe(Layer.provide(PaidMiddlewareLive));
