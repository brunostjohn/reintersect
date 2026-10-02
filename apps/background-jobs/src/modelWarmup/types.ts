import type { ModelProvider, ThirdPartyModelAuth } from "@reintersect/database";
import type { UsageSnapshot } from "@reintersect/effect/ai";
import type { AiGenerationCause } from "@reintersect/effect/errors";
import type { ModelDetails, ReasoningEffort } from "@reintersect/effect/schema";
import type { Option } from "effect";
import { Schema } from "effect";

export type ModelWarmupOutcome = NonNullable<ThirdPartyModelAuth["warmupOutcome"]>;

export type WarmupAccountState = Pick<
  ThirdPartyModelAuth,
  | "provider"
  | "refreshFailedAt"
  | "usingExtraUsage"
  | "sessionUsedPercent"
  | "sessionResetsAt"
  | "weeklyUsedPercent"
  | "weeklyResetsAt"
  | "usageObservedAt"
  | "limitedUntil"
>;

export interface WarmupAccountRef {
  readonly id: string;
  readonly userId: string;
  readonly provider: ModelProvider;
}

export interface WarmupVerdict {
  readonly outcome: ModelWarmupOutcome;
  readonly resetsAt: Option.Option<Date>;
}

export type UsageWindow = Option.Option.Value<UsageSnapshot["session"]>;

export interface PreSendOptions {
  readonly account: WarmupAccountState;
  readonly now: number;
}

export interface PreSendCheck {
  readonly outcome: ModelWarmupOutcome;
  readonly applies: (options: PreSendOptions) => boolean;
}

export interface ObservedAccountOptions extends PreSendOptions {
  readonly usage: UsageSnapshot;
}

export interface SessionStartOptions {
  readonly sentAt: number;
  readonly resetsAt: number;
}

export interface CodexUsageRead {
  readonly usedPercent: number;
  readonly resetsAt: number;
}

export interface CodexReadsOptions {
  readonly sentAt: number;
  readonly reads: ReadonlyArray<CodexUsageRead>;
}

export interface SessionVerdictOptions {
  readonly sentAt: number;
  readonly session: Option.Option<UsageWindow>;
}

export interface GenerationFailureOptions {
  readonly cause: AiGenerationCause;
  readonly provider: ModelProvider;
  readonly now: number;
}

export interface WarmupModel {
  readonly model: ModelDetails;
  readonly reasoningEffort: ReasoningEffort | undefined;
}

export interface WarmupSendOptions extends WarmupModel {
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly accountId: string;
}

export interface WarmupSendResult {
  readonly sentAt: number;
  readonly headers: Headers;
}

export interface VerifyWarmupOptions {
  readonly account: WarmupAccountRef;
  readonly modelId: string;
  readonly sent: WarmupSendResult;
}

export interface CodexReadsState {
  readonly attempts: number;
  readonly snapshots: ReadonlyArray<UsageSnapshot>;
}

export interface ObservedUsageOptions {
  readonly account: WarmupAccountRef;
  readonly usage: UsageSnapshot;
}

export interface RecordWarmupOutcomeOptions {
  readonly account: WarmupAccountRef;
  readonly dayLocal: string;
  readonly plannedAt: number;
  readonly outcome: ModelWarmupOutcome;
  readonly at: number;
  readonly resetsAt: Option.Option<Date>;
}

export type WarmupAccount = WarmupAccountRef & WarmupAccountState;

export interface CurrentStateOptions {
  readonly account: WarmupAccount;
  readonly now: number;
}

export interface SendAndVerifyOptions {
  readonly account: WarmupAccountRef;
  readonly plannedAt: number;
}

export interface WarmupAttempt {
  readonly at: number;
  readonly verdict: WarmupVerdict;
}

export interface WarmAccountPayload {
  readonly authId: string;
  readonly userId: string;
  readonly dayLocal: string;
  readonly plannedAt: number;
}

export const WarmupFailureReason = Schema.Literal(
  "credentials_missing",
  "credentials_rejected",
  "session_limit",
  "usage_limit",
  "billing",
  "rate_limited",
  "overloaded",
  "unavailable",
  "network",
  "timeout",
  "rejected",
  "unknown",
);
export type WarmupFailureReason = Schema.Schema.Type<typeof WarmupFailureReason>;

export class WarmupSendFailed extends Schema.TaggedError<WarmupSendFailed>()("WarmupSendFailed", {
  reason: WarmupFailureReason,
  status: Schema.Option(Schema.Number),
}) {}

export class WarmupModelListFailed extends Schema.TaggedError<WarmupModelListFailed>()(
  "WarmupModelListFailed",
  {},
) {}

export type WarmupAttemptFailure = WarmupSendFailed | WarmupModelListFailed;
