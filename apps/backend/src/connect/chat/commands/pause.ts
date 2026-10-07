import type { ChatPauseReason } from "./types";
import { Array, Match, Option } from "effect";

const BILLING_PAUSE_REASONS: ReadonlyArray<string> = [
  "subscription_lapsed",
  "host_subscription_lapsed",
];

const APP_REMOVED_PAUSE_REASONS: ReadonlyArray<string> = [
  "app_uninstalled",
  "tokens_revoked",
  "bot_removed",
  "guild_removed",
];

export const chatPauseReason = (statusReason: Option.Option<string>) =>
  Option.match(statusReason, {
    onNone: () => "unknown" as const,
    onSome: (reason) =>
      Match.value(reason).pipe(
        Match.withReturnType<ChatPauseReason>(),
        Match.when(
          (value) => Array.contains(BILLING_PAUSE_REASONS, value),
          () => "billing",
        ),
        Match.when(
          (value) => Array.contains(APP_REMOVED_PAUSE_REASONS, value),
          () => "appRemoved",
        ),
        Match.orElse(() => "delivery"),
      ),
  });

export const offersResume = (reason: ChatPauseReason) =>
  reason === "appRemoved" || reason === "delivery";
