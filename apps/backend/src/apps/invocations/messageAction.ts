import type { AppMessageActionOutcomeSchema, AppMessageActionTargetSchema } from "./rpc";
import type { InvocationActor } from "./types";
import {
  AnalyticsService,
  AppInteractiveDeliveries,
  AppInvocationRejectedError,
  createAppInvocation,
  declaredAppMessageAction,
  installAnalyticsKind,
  mintAppInvocationToken,
  recordAppCircleInvitations,
} from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect, Fiber, Match, Option } from "effect";
import { buildActionContext } from "./context";
import { warnDispatchFailure } from "./failures";
import { loadInvocationInstall } from "./install";
import { settleInvocation, streamsAnswers } from "./settle";
import { loadActionTarget } from "./target";

type AppMessageActionOutcome = typeof AppMessageActionOutcomeSchema.Type;

const CONTEXT_COLUMNS = {
  message: "Message",
  thread: "Thread",
  conversation: "Conversation",
} as const;

interface AnswerParts {
  readonly content?: unknown;
  readonly block?: unknown;
}

const resultKind = ({ content, block }: AnswerParts) =>
  Match.value({ content: content !== undefined, block: block !== undefined }).pipe(
    Match.when({ content: true, block: true }, () => "reply_and_block" as const),
    Match.when({ block: true }, () => "block" as const),
    Match.when({ content: true }, () => "reply" as const),
    Match.orElse(() => "none" as const),
  );

export interface RunAppMessageActionOptions {
  readonly actor: InvocationActor;
  readonly installId: string;
  readonly actionId: string;
  readonly target: typeof AppMessageActionTargetSchema.Type;
}

export const runAppMessageAction = Effect.fn("appInvocations.runMessageAction")(function* ({
  actor,
  installId,
  actionId,
  target,
}: RunAppMessageActionOptions) {
  const deliveries = yield* AppInteractiveDeliveries;
  const analytics = yield* AnalyticsService;

  const install = yield* loadInvocationInstall({ actor, installId });
  const action = yield* Option.match(declaredAppMessageAction(install.manifest, actionId), {
    onNone: () => Effect.fail(new AppInvocationRejectedError({ reason: "unavailable" })),
    onSome: Effect.succeed,
  });
  const loaded = yield* loadActionTarget(actor, target);

  yield* Effect.transposeMapOption(Option.fromNullable(loaded.teamId), (circleId) =>
    recordAppCircleInvitations([{ installId: install.installId, circleId }]),
  );

  const context = yield* buildActionContext({
    level: action.context,
    target: loaded,
    invokerMemberId: actor.memberId,
  });
  const { token, tokenHash } = yield* mintAppInvocationToken;
  const invocation = {
    kind: "MessageAction" as const,
    name: actionId,
    invokerMemberId: actor.memberId,
    teamId: loaded.teamId,
    postId: loaded.conversationId,
    partnerMemberId: loaded.partnerMemberId,
    targetCommentId: loaded.targetCommentId,
    targetMessageId: loaded.targetMessageId,
  };
  const dispatch = Effect.gen(function* () {
    const { id: invocationId } = yield* createAppInvocation({
      data: {
        ...invocation,
        appId: install.appId,
        installId: install.installId,
        organizationId: actor.orgId,
        label: action.label,
        context: CONTEXT_COLUMNS[action.context],
      },
      tokenHash,
    });
    const delivered = yield* deliveries
      .messageActionRun({
        installId: install.installId,
        actorMemberId: actor.memberId,
        data: {
          id: actionId,
          message: {
            id: loaded.message.id,
            conversationId: loaded.conversationId,
            text: loaded.message.text,
            author: loaded.message.author,
          },
          context,
          surface:
            loaded.partnerMemberId === null
              ? {
                  kind: "circle",
                  circleId: loaded.teamId ?? "",
                  conversationId: loaded.conversationId,
                }
              : { kind: "dm", partnerMemberId: loaded.partnerMemberId },
          invocationId,
          interactionToken: token,
        },
      })
      .pipe(Effect.either);
    const settled = yield* settleInvocation({
      invocation: { ...invocation, id: invocationId },
      install,
      delivered,
    });
    const session = analytics.forSubject({
      ...actor,
      ...(loaded.teamId === null ? {} : { circleId: loaded.teamId }),
    });
    const properties = {
      app_id: install.appId,
      install_kind: installAnalyticsKind(install.kind),
      action_id: actionId,
      host: loaded.host,
    };

    yield* Match.value(settled).pipe(
      Match.tagsExhaustive({
        Failed: ({ analyticsReason }) =>
          session.capture("app_message_action_failed", { ...properties, reason: analyticsReason }),
        Deferred: ({ visibility, streaming }) =>
          session.capture("app_message_action_run", {
            ...properties,
            context: action.context,
            visibility: "deferred",
            deferred_visibility: visibility,
            result: "none",
            has_notice: false,
            streamed: streaming,
          }),
        Answered: ({ visibility, answer }) =>
          session.capture("app_message_action_run", {
            ...properties,
            context: action.context,
            visibility,
            result: resultKind(answer),
            has_notice: answer.notice !== undefined,
            streamed: streamsAnswers(answer),
          }),
        Superseded: () => Effect.void,
      }),
      logAndIgnoreFailure({
        label: "Capturing an app message action outcome failed",
        context: { invocationId },
      }),
    );

    const outcome = Match.value(settled).pipe(
      Match.withReturnType<Option.Option<AppMessageActionOutcome>>(),
      Match.tagsExhaustive({
        Failed: ({ outcomeReason }) => Option.some({ status: "failed", reason: outcomeReason }),
        Deferred: () => Option.none(),
        Superseded: () => Option.none(),
        Answered: ({ notice, posted }) =>
          Option.some({
            status: "completed",
            ...(notice === undefined ? {} : { notice }),
            ...(posted.resultCommentId === undefined ? {} : { replyId: posted.resultCommentId }),
            ...(posted.blockId === undefined ? {} : { blockId: posted.blockId }),
          }),
      }),
    );

    return {
      invocationId,
      ...Option.match(outcome, { onNone: () => ({}), onSome: (value) => ({ outcome: value }) }),
    };
  });

  return yield* dispatch.pipe(
    Effect.tapErrorCause(warnDispatchFailure({ installId: install.installId, actionId })),
    Effect.forkDaemon,
    Effect.flatMap(Fiber.join),
  );
});
