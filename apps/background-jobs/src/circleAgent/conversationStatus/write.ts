import type { CircleAgentFailureCategory } from "#circleAgent/turnTypes";
import type { StatusChangeOptions, StatusWriteFailure, WriteStatusOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Effect, Option } from "effect";
import { withAppCardEvents } from "#apps/events/structureHooks";
import { scheduleStatusChangeNotifications } from "#notifications/circleChat/scheduling";
import {
  STATUS_FAILED_MESSAGE,
  STATUS_READ_ONLY_MESSAGE,
  STATUS_UNAVAILABLE_MESSAGE,
} from "./messages.ts";

export const STATUS_INTERNAL_FAILURE: StatusWriteFailure = {
  message: STATUS_FAILED_MESSAGE,
  category: "unknown",
};

const writeFailed = (message: string, category: CircleAgentFailureCategory) =>
  Effect.succeed(Option.some<StatusWriteFailure>({ message, category }));

const writeBroke = (cause: unknown) =>
  Effect.logError("Circle agent status change failed", { cause }).pipe(
    Effect.as(Option.some(STATUS_INTERNAL_FAILURE)),
  );

export const writeStatus = Effect.fn("circleAgent.conversationStatus.write")(function* ({
  turn,
  target,
  choice,
  changeId,
  correctionId,
}: WriteStatusOptions) {
  const zero = yield* ServerZero;
  const member = yield* CurrentUser;

  return yield* zero
    .runMutator(circleChatClientMutators.setStatus, {
      args: {
        teamId: turn.circleId,
        postId: target.postId,
        phase: choice.phase,
        circleStatusId: choice.circleStatusId,
        changeId,
        correctionId,
      },
      ctx: member,
    })
    .pipe(
      withAppCardEvents({
        teamId: turn.circleId,
        organizationId: turn.organizationId,
        postIds: [target.postId],
      }),
      Effect.as(Option.none<StatusWriteFailure>()),
      Effect.catchTags({
        InvalidArgumentException: ({ message }) => writeFailed(message, "rejected"),
        NoSuchElementException: () => writeFailed(STATUS_UNAVAILABLE_MESSAGE, "rejected"),
        ConnectCircleReadOnlyError: () => writeFailed(STATUS_READ_ONLY_MESSAGE, "no_permission"),
        ZeroError: writeBroke,
        PrismaConnectionError: writeBroke,
      }),
    );
});

export const statusChangeRecorded = Effect.fn("circleAgent.conversationStatus.recorded")(function* (
  changeId: string,
) {
  const db = yield* PrismaService;

  const change = yield* db.conversationStatusChange.findUnique({
    where: { id: changeId },
    select: { id: true },
  });

  return change !== null;
});

export const afterStatusChange = Effect.fn("circleAgent.conversationStatus.afterChange")(
  function* ({ turn, target, changeId, correctionId }: StatusChangeOptions) {
    const analytics = yield* AnalyticsService;
    const member = yield* CurrentUser;

    yield* scheduleStatusChangeNotifications({
      teamId: turn.circleId,
      postId: target.postId,
      changeId,
    });
    yield* analytics
      .forSubject({ circleId: turn.circleId, ...member })
      .capture("circle_chat_correction_made", {
        correction_id: correctionId,
        kind: "status_override",
        message_count: 0,
        origin: "circle_agent",
        $insert_id: `circle-chat-correction-made-${correctionId}`,
      });
  },
);
