import type {
  JoinBeginFailureLineOptions,
  JoinChatOutcome,
  JoinClosedReason,
  JoinFailureCopyOptions,
  JoinInvalidCopy,
  JoinInvalidReason,
  JoinInvalidState,
  JoinPath,
  JoinRequestFailureLineOptions,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { CONNECT_CHAT_PEER_KINDS, CONNECT_INVITE_TTL } from "@reintersect/effect/schema/connect";
import { Array, Duration, Match, Option, Schema } from "effect";
import { INVITER_SLOT, WORKSPACE_SLOT } from "./inviteSentence";
import { joinRequestFailure } from "./joinRequests";

const JOIN_INVALID_COPY: Record<JoinInvalidReason, () => string> = {
  expired: m.connect_join_invalid_expired,
  consumed: m.connect_join_invalid_consumed,
  revoked: m.connect_join_invalid_revoked,
  unknown: m.connect_join_invalid_unknown,
};

interface InviteSlotInputs {
  readonly inviter: string;
  readonly workspace: string;
  readonly count: number;
}

interface ClosedInviteMessages {
  readonly title: () => string;
  readonly named: (inputs: InviteSlotInputs) => string;
  readonly unnamed: (inputs: InviteSlotInputs) => string;
}

const CLOSED_INVITE_MESSAGES: Record<JoinClosedReason, ClosedInviteMessages> = {
  expired: {
    title: m.connect_join_invalid_expired_title,
    named: m.connect_join_invalid_expired_body,
    unnamed: m.connect_join_invalid_expired_body_no_inviter,
  },
  consumed: {
    title: m.connect_join_invalid_consumed_title,
    named: m.connect_join_invalid_consumed_body,
    unnamed: m.connect_join_invalid_consumed_body_no_inviter,
  },
  revoked: {
    title: m.connect_join_invalid_revoked_title,
    named: m.connect_join_invalid_revoked_body,
    unnamed: m.connect_join_invalid_revoked_body_no_inviter,
  },
};

const INVITE_SLOT_INPUTS: InviteSlotInputs = {
  inviter: INVITER_SLOT,
  workspace: WORKSPACE_SLOT,
  count: Duration.toDays(CONNECT_INVITE_TTL),
};

export const joinInvalidCopy = (state: JoinInvalidState) =>
  Match.value(state).pipe(
    Match.withReturnType<JoinInvalidCopy>(),
    Match.when({ reason: "unknown" }, () => ({
      title: m.connect_join_invalid_unknown_title(),
      body: m.connect_join_invalid_unknown_body(),
      parties: undefined,
    })),
    Match.orElse(({ reason, parties }) => {
      const messages = CLOSED_INVITE_MESSAGES[reason];
      const body = parties.invitedBy ? messages.named : messages.unnamed;

      return { title: messages.title(), body: body(INVITE_SLOT_INPUTS), parties };
    }),
  );

export const JOIN_SLACK_TIMED_OUT_COPY: JoinInvalidCopy = {
  title: m.connect_join_slack_timed_out_title(),
  body: m.connect_join_slack_timed_out_body(),
  parties: undefined,
};

export const JOIN_DISCORD_TIMED_OUT_COPY: JoinInvalidCopy = {
  title: m.connect_discord_join_timed_out_title(),
  body: m.connect_discord_join_timed_out_body(),
  parties: undefined,
};

export const JoinChatOutcomeSchema = Schema.Literal("denied", "failed", "expired");

export const JOIN_SLACK_OUTCOME_COPY: Record<JoinChatOutcome, () => string> = {
  denied: m.connect_join_slack_denied,
  failed: m.connect_join_slack_failed,
  expired: m.connect_join_slack_expired_retry,
};

export const JOIN_DISCORD_OUTCOME_COPY: Record<JoinChatOutcome, () => string> = {
  denied: m.connect_discord_join_denied,
  failed: m.connect_discord_join_failed,
  expired: m.connect_discord_join_expired_retry,
};

export const parseChatOutcome = (value: string | null) =>
  Schema.decodeUnknownOption(JoinChatOutcomeSchema)(value);

export const joinChatProviders = (paths: ReadonlyArray<JoinPath>) =>
  Array.filter(CONNECT_CHAT_PEER_KINDS, (provider) => Array.contains(paths, provider));

const introMessages = (paths: ReadonlyArray<JoinPath>) =>
  Match.value({
    slack: Array.contains(paths, "slack"),
    discord: Array.contains(paths, "discord"),
  }).pipe(
    Match.when({ slack: true, discord: true }, () => ({
      withReintersect: m.connect_join_intro_chat,
      chatOnly: m.connect_join_intro_chat_only,
    })),
    Match.when({ discord: true }, () => ({
      withReintersect: m.connect_discord_join_intro,
      chatOnly: m.connect_discord_join_intro_only,
    })),
    Match.orElse(() => ({
      withReintersect: m.connect_join_intro,
      chatOnly: m.connect_join_intro_slack_only,
    })),
  );

export const joinIntro = (paths: ReadonlyArray<JoinPath>) => {
  const messages = introMessages(paths);

  return Array.contains(paths, "reintersect") ? messages.withReintersect() : messages.chatOnly();
};

export const joinFailureCopy = ({ failure, fallback, alreadyConnected }: JoinFailureCopyOptions) =>
  Match.value(failure).pipe(
    Match.tag("ConnectInviteInvalidError", ({ reason }) => JOIN_INVALID_COPY[reason]()),
    Match.tag("ConnectSlackChannelUnavailableError", ({ reason }) =>
      Match.value(reason).pipe(
        Match.when("not_found", () => m.connect_join_channel_not_found()),
        Match.when("archived", () => m.connect_join_channel_archived()),
        Match.when("connected_elsewhere", () => m.connect_join_channel_connected_elsewhere()),
        Match.orElse(() => m.connect_join_channel_needs_invite()),
      ),
    ),
    Match.tag("ConnectDiscordChannelUnavailableError", ({ reason }) =>
      Match.value(reason).pipe(
        Match.when("not_found", () => m.connect_discord_join_channel_not_found()),
        Match.when("missing_permissions", () =>
          m.connect_discord_join_channel_missing_permissions(),
        ),
        Match.when("tag_required", () => m.connect_discord_join_channel_tag_required()),
        Match.when("webhook_limit", () => m.connect_discord_join_channel_webhook_limit()),
        Match.when("connected_elsewhere", () => m.connect_join_channel_connected_elsewhere()),
        Match.exhaustive,
      ),
    ),
    Match.tag("ConnectAlreadyConnectedError", () => alreadyConnected()),
    Match.tag("SlackOAuthHandoffInvalidError", () => m.connect_join_slack_session_expired()),
    Match.tag("ConnectSlackInstallationRevokedError", () => m.connect_join_slack_revoked()),
    Match.tag("ConnectDiscordInstallationRevokedError", () => m.connect_discord_join_revoked()),
    Match.tag("AlreadyExistsException", () => m.connect_join_reintersect_name_taken()),
    Match.tag("RateLimitError", () => m.connect_join_rate_limited()),
    Match.orElse(() => fallback()),
  );

export const joinRequestFailureLine = ({ error, ...copy }: JoinRequestFailureLineOptions) =>
  Option.match(joinRequestFailure(error), {
    onNone: copy.fallback,
    onSome: (failure) => joinFailureCopy({ failure, ...copy }),
  });

export const joinBeginFailureLine = ({ provider, error }: JoinBeginFailureLineOptions) =>
  Match.value(provider).pipe(
    Match.when("slack", () =>
      joinRequestFailureLine({
        error,
        fallback: m.connect_join_begin_failed,
        alreadyConnected: m.connect_join_slack_already_connected,
      }),
    ),
    Match.when("discord", () =>
      Option.exists(joinRequestFailure(error), ({ _tag }) => _tag === "ConnectDisabledError")
        ? m.connect_discord_join_unavailable()
        : joinRequestFailureLine({
            error,
            fallback: m.connect_discord_join_begin_failed,
            alreadyConnected: m.connect_discord_join_already_connected,
          }),
    ),
    Match.exhaustive,
  );
