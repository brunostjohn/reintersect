import type { JoinFailure, JoinInvalidReason } from "@reintersect/connect-svelte/join";
import { joinFailureCopy } from "@reintersect/connect-svelte/join";
import { Match, Option, Predicate } from "effect";

interface ConnectJoinFailureEnvelope {
  readonly _tag: "EffectQueryFailure";
  readonly failure: JoinFailure;
}

const isFailureEnvelope = (error: unknown): error is ConnectJoinFailureEnvelope =>
  Predicate.isRecord(error) &&
  error._tag === "EffectQueryFailure" &&
  Predicate.isRecord(error.failure) &&
  Predicate.isString(error.failure._tag);

export const inviteInvalidReason = (error: unknown) => {
  if (!isFailureEnvelope(error)) return Option.none<JoinInvalidReason>();

  return Match.value(error.failure).pipe(
    Match.tag("ConnectInviteInvalidError", ({ reason }) => Option.some(reason)),
    Match.orElse(() => Option.none<JoinInvalidReason>()),
  );
};

export const isSlackSessionExpired = (error: unknown) =>
  isFailureEnvelope(error) && error.failure._tag === "SlackOAuthHandoffInvalidError";

export const isDiscordSessionExpired = (error: unknown) =>
  isFailureEnvelope(error) && error.failure._tag === "ConnectDiscordHandoffInvalidError";

export interface JoinFailureLineOptions {
  readonly error: unknown;
  readonly fallback: () => string;
  readonly alreadyConnected: () => string;
}

export const joinFailureLine = ({ error, fallback, alreadyConnected }: JoinFailureLineOptions) =>
  isFailureEnvelope(error)
    ? joinFailureCopy({ failure: error.failure, fallback, alreadyConnected })
    : fallback();
