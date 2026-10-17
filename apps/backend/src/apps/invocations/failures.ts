import { ReintersectAppCircleNotFoundError } from "@reintersect/api/apps";
import {
  ReintersectApiConversationNotFoundError,
  ReintersectApiInvalidDocumentError,
  ReintersectApiInvalidEmojiNameError,
  ReintersectApiReplyNestingLimitError,
  ReintersectApiReplyNotFoundError,
  ReintersectApiServiceUnavailableError,
  ReintersectApiUnsafeLinkError,
} from "@reintersect/api/errors";
import { PrismaConnectionError, PrismaTransactionConflictError } from "@reintersect/database";
import {
  AppDeliveryResponseInvalidError,
  AppDeliveryStatusError,
  AppDeliveryTimeoutError,
  AppDevServerOfflineError,
  AppInteractiveDeliveryError,
  AppInvocationRejectedError,
  appDeliveryFailureCode,
  IntegrationBlockPropsInvalidError,
  IntegrationBlockRenderInvalidError,
  IntegrationBlockStateInvalidError,
  IntegrationBlockTypeUnknownError,
} from "@reintersect/effect/services";
import { Array, Cause, Effect, Match, Option, Schema } from "effect";

export const INVOCATION_FAILURE_REASONS = [
  "timeout",
  "unreachable",
  "app_error",
  "invalid_answer",
  "dev_offline",
] as const;

export type InvocationFailureReason = (typeof INVOCATION_FAILURE_REASONS)[number];

export const isTargetGone = Schema.is(
  Schema.Union(
    ReintersectApiConversationNotFoundError,
    ReintersectApiReplyNotFoundError,
    ReintersectAppCircleNotFoundError,
    ReintersectApiReplyNestingLimitError,
  ),
);

const isUnavailable = Schema.is(
  Schema.Union(
    AppInteractiveDeliveryError,
    ReintersectApiServiceUnavailableError,
    Schema.instanceOf(PrismaConnectionError),
    Schema.instanceOf(PrismaTransactionConflictError),
  ),
);

const isInvalidReply = Schema.is(
  Schema.Union(
    AppDeliveryResponseInvalidError,
    ReintersectApiInvalidDocumentError,
    ReintersectApiInvalidEmojiNameError,
    ReintersectApiUnsafeLinkError,
  ),
);

export const isInvalidBlock = Schema.is(
  Schema.Union(
    IntegrationBlockTypeUnknownError,
    IntegrationBlockPropsInvalidError,
    IntegrationBlockStateInvalidError,
    IntegrationBlockRenderInvalidError,
  ),
);

export const storedFailureReason = (failure: unknown): InvocationFailureReason =>
  Match.value(failure).pipe(
    Match.when(Schema.is(AppDeliveryTimeoutError), () => "timeout" as const),
    Match.when(Schema.is(AppDeliveryStatusError), () => "app_error" as const),
    Match.when(
      (candidate: unknown) => isInvalidReply(candidate) || isInvalidBlock(candidate),
      () => "invalid_answer" as const,
    ),
    Match.when(Schema.is(AppDevServerOfflineError), () => "dev_offline" as const),
    Match.orElse(() => "unreachable" as const),
  );

export const analyticsFailureReason = (failure: unknown) =>
  Match.value(failure).pipe(
    Match.when(Schema.is(AppInteractiveDeliveryError), (delivery) =>
      appDeliveryFailureCode(delivery),
    ),
    Match.when(isInvalidBlock, () => "invalid_block" as const),
    Match.when(isInvalidReply, () => "invalid_answer" as const),
    Match.orElse(() => "unexpected" as const),
  );

export const actionOutcomeReason = (failure: unknown) =>
  Match.value(failure).pipe(
    Match.when(isTargetGone, () => "missing" as const),
    Match.when(isUnavailable, () => "unavailable" as const),
    Match.when(
      (candidate: unknown) => isInvalidReply(candidate) || isInvalidBlock(candidate),
      () => "invalid" as const,
    ),
    Match.orElse(() => "failed" as const),
  );

export const rejectionOf = (failure: unknown) =>
  Match.value(failure).pipe(
    Match.when(Schema.is(AppInvocationRejectedError), (rejected) => rejected),
    Match.orElse(() => new AppInvocationRejectedError({ reason: "unavailable" })),
  );

const TaggedFailureSchema = Schema.Struct({ _tag: Schema.String });

export const warnDispatchFailure =
  (context: Readonly<Record<string, string>>) => (cause: Cause.Cause<unknown>) =>
    Effect.logWarning("An app invocation dispatch failed", {
      ...context,
      failures: Array.filterMap(Cause.failures(cause), (failure) =>
        Option.map(Schema.decodeUnknownOption(TaggedFailureSchema)(failure), ({ _tag }) => _tag),
      ),
      defect: Cause.isDie(cause),
      interrupted: Cause.isInterrupted(cause),
    });
