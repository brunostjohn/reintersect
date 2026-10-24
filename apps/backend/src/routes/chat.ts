import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { getUserContent } from "@reintersect/background-jobs/ai";
import { assertAgentWritesAllowed, HarnessSessions } from "@reintersect/background-jobs/services";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  updateConversationState,
} from "@reintersect/database/turnState";
import { toSSEStream } from "@reintersect/effect";
import { GenericError, InvalidTiptapContentError, NotFoundError } from "@reintersect/effect/errors";
import {
  CredentialOwner,
  generationTraceLinks,
  RedisClientService,
  ResumableStreams,
  validateModelSelection,
} from "@reintersect/effect/services";
import {
  containsSystemMetadataSentinel,
  SYSTEM_METADATA_SENTINEL_REJECTION,
} from "@reintersect/effect/utils";
import { INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { GENERATION_REQUEST_STALE_MS } from "@reintersect/zero/mutations";
import { Clock, Duration, Effect, Layer, Match, Option, Predicate, Schedule } from "effect";
import { Api } from "#api";
import { CurrentPaid } from "#client";
import { PaidMiddlewareLive } from "#middleware/index";
import { guardChatAgent } from "#routes/chatAgentLock";
import { resetAgentSession } from "#routes/chatAgentSession";
import {
  codingCommandOutput,
  codingCommandStream,
  sendCodingCommandInput,
  stopCodingCommand,
} from "#routes/chatCodingCommand";
import { codingReview, codingReviewFile, codingReviewPatches } from "#routes/chatCodingReview";
import { codingReviewEvents } from "#routes/chatCodingReviewEvents";
import { wakeCodingSandbox } from "#routes/chatCodingSandbox";
import { lockChatGeneration } from "#routes/chatGenerationLock";
import { agentItemOutput } from "#routes/chatItemOutput";
import { recordChatParticipation } from "#routes/chatParticipation";
import * as ChatStream from "#routes/chatStreamConfiguration";
import { filterResumeStream } from "#routes/chatStreamResume";
import { cancelConversationGeneration } from "#services/generationCancellation";
import {
  agentConversationAccessibleBy,
  agentConversationWritableBy,
} from "#services/realtimeActivityAccess";

const nothingToResume = HttpServerResponse.empty({ status: 204 });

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

        yield* assertAgentWritesAllowed.pipe(
          Effect.catchTags({
            AgentWritesPaused: (error) => new GenericError({ message: error.message }),
            RedisError: () => new GenericError({ message: "Failed to check agent availability" }),
          }),
        );

        const resumable = rs.forAI<AgentUIMessage>();

        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": streamId,
          "gen_ai.conversation.id": id,
          "gen_ai.provider.name": modelProvider,
          "gen_ai.request.model": modelId,
        });

        const userContent = getUserContent(newUiMessage);
        if (userContent && getMatchingNodes(userContent, "poll").length > 0) {
          return yield* new InvalidTiptapContentError({
            message: "Polls belong in posts or replies",
          });
        }

        if (userContent && getMatchingNodes(userContent, INTEGRATION_BLOCK).length > 0) {
          return yield* new InvalidTiptapContentError({
            message: "App blocks belong in posts, replies or direct messages",
          });
        }

        if (containsSystemMetadataSentinel(userContent)) {
          return yield* new InvalidTiptapContentError({
            message: SYSTEM_METADATA_SENTINEL_REJECTION,
          });
        }

        yield* validateModelSelection({
          modelProvider,
          owner: CredentialOwner.User({ userId: user.id }),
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
            select: {
              id: true,
              memberId: true,
              conversationType: true,
              hasMultipleParticipants: true,
            },
          })
          .pipe(
            Effect.catchTag("PrismaConnectionError", (error) => Effect.die(error)),
            Effect.andThen(Option.fromNullable),
            Effect.catchTag(
              "NoSuchElementException",
              () => new NotFoundError({ message: "Chat not found" }),
            ),
          );

        yield* guardChatAgent({
          conversationType: chat.conversationType,
          modelProvider,
          message: newUiMessage,
        });

        const oneShot = redis.oneShot(streamId);
        const unlockId = yield* lockChatGeneration({
          conversationId: id,
          conversationType: chat.conversationType,
        });

        const stageAndSchedule = Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;

          const joinsAnotherMember = member.id !== chat.memberId && !chat.hasMultipleParticipants;
          const staged = yield* db
            .$transaction(
              updateConversationState({
                conversationId: id,
                data: { generationRequestedAt: new Date(now), generationRequestedById: member.id },
              }).pipe(
                Effect.tap((requested) =>
                  db.memberAgentConversation
                    .updateMany({ where: { id }, data: { hasMultipleParticipants: true } })
                    .pipe(Effect.when(() => requested > 0 && joinsAnotherMember)),
                ),
              ),
            )
            .pipe(
              Effect.tapError((error) =>
                Effect.logError("Failed to stage pending generation", error),
              ),
              Effect.mapError(
                () => new GenericError({ message: "Failed to stage pending generation" }),
              ),
            );

          if (staged === 0) {
            return yield* new NotFoundError({ message: "Chat not found" });
          }

          yield* recordChatParticipation({ conversationId: id, memberId: member.id, now });

          yield* scheduleJob("run-generation", {
            idempotencyKey: streamId,
            payload: {
              memberId: member.id,
              newUiMessage,
              chatId: id,
              conversationType: chat.conversationType,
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
              updateConversationState({
                conversationId: id,
                where: { ongoingStreamId: null },
                data: { generationRequestedAt: null, hasError: true },
              }).pipe(Effect.ignore),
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
              schedule: Schedule.spaced(ChatStream.PENDING_STREAM_POLL_INTERVAL),
              until: Option.isSome,
            }),
          ),
        ).pipe(
          Effect.timeout(ChatStream.GENERATION_HANDOFF_TIMEOUT),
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
              headers: ChatStream.SSE_RESPONSE_HEADERS,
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
      Effect.fn("chat.stream.route")(function* ({
        path: { id },
        urlParams: { wait, message, step },
      }) {
        const db = yield* PrismaService;
        const { member, org, user } = yield* CurrentPaid;
        const rs = yield* ResumableStreams;

        const resumable = rs.forAI<AgentUIMessage>();
        const requestedAt = yield* Clock.currentTimeMillis;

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
              select: conversationTurnStateSelect,
            })
            .pipe(
              Effect.catchTags({
                PrismaRecordNotFoundError: () => new NotFoundError({ message: "Chat not found" }),
                PrismaConnectionError: (error) => Effect.die(error),
              }),
            );
          const { ongoingStreamId, generationRequestedAt } = conversationTurnState(chat);
          const now = yield* Clock.currentTimeMillis;

          return {
            streamId: Option.fromNullable(ongoingStreamId),
            isPending:
              generationRequestedAt !== null &&
              now - generationRequestedAt.getTime() < GENERATION_REQUEST_STALE_MS,
          };
        });

        const noStream = { streamId: Option.none<string>(), isPending: false };
        const state = yield* wait === undefined
          ? readStreamState
          : readStreamState.pipe(
              Effect.filterOrFail(
                ({ streamId, isPending }) => Option.isSome(streamId) || !isPending,
                () => new ChatStream.StreamStillPendingError(),
              ),
              Effect.retry({
                schedule: Schedule.spaced(ChatStream.PENDING_STREAM_POLL_INTERVAL),
                while: (error) => error._tag === "StreamStillPendingError",
              }),
              Effect.timeout(ChatStream.GENERATION_HANDOFF_TIMEOUT),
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

        const ongoingStreamId = state.streamId.value;
        const streamLinks = yield* generationTraceLinks(ongoingStreamId);

        yield* Effect.linkSpanCurrent(streamLinks);
        yield* Effect.annotateCurrentSpan({
          "chat.stream_id": ongoingStreamId,
          "chat.stream_state": "attached",
          "chat.trace_continued": streamLinks.length > 0,
        });

        const recentStreamState = yield* readStreamState.pipe(
          Effect.cachedWithTTL(ChatStream.STREAM_CREATION_RECHECK_INTERVAL),
        );

        const streamStillExpected = recentStreamState.pipe(
          Effect.map((recent) => Option.contains(recent.streamId, ongoingStreamId)),
          Effect.catchTag("NotFoundError", () => Effect.succeed(false)),
        );

        const attachStartedAt = yield* Clock.currentTimeMillis;
        const attachBudget =
          wait === undefined
            ? ChatStream.RESUME_ACK_TIMEOUT
            : Duration.max(
                Duration.zero,
                Duration.subtract(
                  ChatStream.GENERATION_HANDOFF_TIMEOUT,
                  Duration.millis(attachStartedAt - requestedAt),
                ),
              );

        const annotateStreamWait = Effect.gen(function* () {
          const attachedAt = yield* Clock.currentTimeMillis;

          yield* Effect.annotateCurrentSpan("chat.stream_wait_ms", attachedAt - requestedAt);
        });

        const resume = Option.all({
          messageId: Option.fromNullable(message),
          step: Option.fromNullable(step),
        });
        const isSealed = yield* Effect.cachedFunction((assistantMessageId: string) =>
          db.memberAgentConversationAssistantMessage
            .findFirst({
              where: { id: assistantMessageId, conversationId: id, completedAt: { not: null } },
              select: { id: true },
            })
            .pipe(
              Effect.map(Predicate.isNotNull),
              Effect.catchTag("PrismaConnectionError", (error) =>
                Effect.logWarning(
                  "Failed to check whether a resumed message is sealed",
                  error,
                ).pipe(Effect.as(false)),
              ),
            ),
        );

        return yield* resumable.get(ongoingStreamId).pipe(
          Effect.retry({
            schedule: Schedule.spaced(ChatStream.RESUME_ACK_RETRY_INTERVAL),
            while: (error) =>
              wait === undefined
                ? error._tag === "ResumableStreamsError"
                : Match.value(error).pipe(
                    Match.tag("ResumableStreamsError", () => Effect.succeed(true)),
                    Match.tag("ResumableStreamNotFoundError", () => streamStillExpected),
                    Match.orElse(() => Effect.succeed(false)),
                  ),
          }),
          Effect.timeout(attachBudget),
          Effect.tap(() => annotateStreamWait),
          Effect.map((stream) =>
            HttpServerResponse.stream(
              toSSEStream(filterResumeStream({ chunks: stream, resume, isSealed })),
              {
                contentType: "text/event-stream",
                headers: ChatStream.SSE_RESPONSE_HEADERS,
              },
            ),
          ),
          Effect.catchTags({
            ResumableStreamNotFoundError: () => Effect.succeed(nothingToResume),
            ResumableStreamsStreamAlreadyDoneError: () => Effect.succeed(nothingToResume),
            TimeoutException: (error) =>
              wait === undefined ? Effect.fail(error) : Effect.succeed(nothingToResume),
          }),
          Effect.tapError((error) => Effect.logError("Failed to get stream", error)),
          Effect.mapError(() => new GenericError({ message: "Failed to get stream" })),
        );
      }),
    )
    .handle("codingCommandStream", ({ path: { id, commandId } }) =>
      codingCommandStream(id, commandId),
    )
    .handle("codingCommandOutput", ({ path: { id, commandId }, urlParams: { afterCursor } }) =>
      codingCommandOutput({
        conversationId: id,
        commandId,
        afterCursor: afterCursor ?? 0,
      }),
    )
    .handle("codingCommandInput", ({ path: { id, commandId }, payload: { input } }) =>
      sendCodingCommandInput({ conversationId: id, commandId, input }),
    )
    .handle("codingCommandStop", ({ path: { id, commandId } }) => stopCodingCommand(id, commandId))
    .handle("codingSandboxWake", ({ path: { id } }) => wakeCodingSandbox(id))
    .handle("codingReview", ({ path: { id }, urlParams }) => codingReview(id, urlParams))
    .handle("codingReviewPatches", ({ path: { id }, payload }) => codingReviewPatches(id, payload))
    .handle("codingReviewFile", ({ path: { id }, urlParams }) => codingReviewFile(id, urlParams))
    .handle("codingReviewEvents", ({ path: { id }, urlParams }) =>
      codingReviewEvents(id, urlParams),
    )
    .handle("agentSessionReset", ({ path: { id } }) => resetAgentSession(id))
    .handle("chatItemOutput", ({ path: { id, itemId } }) =>
      agentItemOutput({ conversationId: id, itemId }),
    )
    .handle(
      "stopGeneration",
      Effect.fn("chat.stop.route")(function* ({ path: { id } }) {
        const db = yield* PrismaService;
        const { member, org, user } = yield* CurrentPaid;

        const chat = yield* db.memberAgentConversation
          .findUniqueOrThrow({
            where: {
              id: id,
              AND: [
                agentConversationWritableBy({
                  memberId: member.id,
                  orgId: org.id,
                  userId: user.id,
                }),
              ],
            },
            select: conversationTurnStateSelect,
          })
          .pipe(
            Effect.catchTags({
              PrismaRecordNotFoundError: () => new NotFoundError({ message: "Chat not found" }),
              PrismaConnectionError: (error) => Effect.die(error),
            }),
          );
        const { ongoingStreamId } = conversationTurnState(chat);

        if (ongoingStreamId !== null) {
          const stopLinks = yield* generationTraceLinks(ongoingStreamId);

          yield* Effect.linkSpanCurrent(stopLinks);
          yield* Effect.annotateCurrentSpan({
            "chat.stream_id": ongoingStreamId,
            "chat.trace_continued": stopLinks.length > 0,
            "gen_ai.conversation.id": id,
          });
        }

        const outcome = yield* cancelConversationGeneration(id);

        if (outcome === "idle") {
          return yield* new GenericError({ message: "Chat is not in progress" });
        }

        return yield* HttpServerResponse.empty();
      }),
    ),
).pipe(Layer.provide([PaidMiddlewareLive, HarnessSessions.Default]));
