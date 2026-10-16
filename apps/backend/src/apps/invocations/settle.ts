import type { PrismaConnectionError } from "@reintersect/database";
import type {
  AppInteractiveCompleted,
  AppInteractiveDeliveryError,
  AppInvocationAnswer,
  AppInvocationDeferred,
} from "@reintersect/effect/services";
import type { InvocationInstall, InvocationPosted, InvocationRow } from "./types";
import {
  deferAppInvocation,
  failAppInvocation,
  isAppFailureAnswer,
} from "@reintersect/effect/services";
import { Effect, Either, Match } from "effect";
import { applyInvocationAnswer } from "./answer";
import { answerInStream } from "./answerStream";
import { actionOutcomeReason, analyticsFailureReason, storedFailureReason } from "./failures";

const STORED_VISIBILITY = { public: "Public", private: "Private" } as const;

export type InvocationSettlement =
  | {
      readonly _tag: "Answered";
      readonly visibility: "public" | "private";
      readonly posted: InvocationPosted;
      readonly notice: AppInvocationAnswer["notice"];
      readonly answer: AppInvocationAnswer;
    }
  | {
      readonly _tag: "Deferred";
      readonly visibility: "public" | "private";
      readonly streaming: boolean;
    }
  | {
      readonly _tag: "Failed";
      readonly analyticsReason: ReturnType<typeof analyticsFailureReason> | "app_error";
      readonly outcomeReason: ReturnType<typeof actionOutcomeReason>;
    }
  | { readonly _tag: "Superseded" };

type Delivered = Either.Either<
  AppInteractiveCompleted<AppInvocationAnswer> | AppInvocationDeferred,
  AppInteractiveDeliveryError | PrismaConnectionError
>;

interface SettleInvocationOptions {
  readonly invocation: InvocationRow;
  readonly install: InvocationInstall;
  readonly delivered: Delivered;
}

interface StreamingReply {
  readonly visibility: "public" | "private";
  readonly streaming?: boolean | undefined;
}

export const streamsAnswers = ({ streaming }: StreamingReply) => streaming === true;

const failed = (failure: unknown): InvocationSettlement => ({
  _tag: "Failed",
  analyticsReason: analyticsFailureReason(failure),
  outcomeReason: actionOutcomeReason(failure),
});

const SUPERSEDED: InvocationSettlement = { _tag: "Superseded" };

interface SettleAnswerOptions extends Omit<SettleInvocationOptions, "delivered"> {
  readonly answer: AppInvocationAnswer;
}

const settleAnswer = Effect.fn("appInvocations.settleAnswer")(function* ({
  invocation,
  install,
  answer,
}: SettleAnswerOptions) {
  if (isAppFailureAnswer(answer)) {
    const ended = yield* failAppInvocation({
      invocationId: invocation.id,
      reason: "app_error",
      message: answer.notice?.text ?? null,
    });

    if (!ended) return SUPERSEDED;

    return {
      _tag: "Failed",
      analyticsReason: "app_error",
      outcomeReason: "failed",
    } satisfies InvocationSettlement;
  }

  return yield* applyInvocationAnswer({ invocation, install, answer }).pipe(
    answerInStream({ invocationId: invocation.id, streams: streamsAnswers(answer) }),
    Effect.map(
      ({ visibility, posted }): InvocationSettlement => ({
        _tag: "Answered",
        visibility,
        posted,
        notice: answer.notice,
        answer,
      }),
    ),
    Effect.catchTag("AppInvocationNotFoundError", () => Effect.succeed(SUPERSEDED)),
    Effect.catchAll((failure) =>
      Effect.logInfo("An app invocation answer could not be applied", {
        invocationId: invocation.id,
        reason: failure._tag,
      }).pipe(Effect.as(failed(failure))),
    ),
  );
});

export const settleInvocation = Effect.fn("appInvocations.settle")(function* ({
  invocation,
  install,
  delivered,
}: SettleInvocationOptions) {
  return yield* Either.match(delivered, {
    onLeft: (failure) =>
      failAppInvocation({
        invocationId: invocation.id,
        reason: storedFailureReason(failure),
        message: null,
      }).pipe(Effect.map((ended) => (ended ? failed(failure) : SUPERSEDED))),
    onRight: (reply) =>
      Match.value(reply).pipe(
        Match.tagsExhaustive({
          Deferred: (deferral) =>
            deferAppInvocation({
              invocationId: invocation.id,
              visibility: STORED_VISIBILITY[deferral.visibility],
            }).pipe(
              Effect.as({
                _tag: "Deferred",
                visibility: deferral.visibility,
                streaming: streamsAnswers(deferral),
              } satisfies InvocationSettlement),
            ),
          Completed: ({ result }) => settleAnswer({ invocation, install, answer: result }),
        }),
      ),
  });
});
