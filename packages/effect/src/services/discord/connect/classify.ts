import type { DiscordDeliveryFailure } from "./types";
import { Array, Duration, Match, Option, pipe } from "effect";
import { type DiscordError, type DiscordOperation, DiscordRequestError } from "#errors/discord";

const DISCORD_DEFAULT_RETRY_AFTER = Duration.minutes(1);

const UNKNOWN_MESSAGE = 10_008;

const UNKNOWN_WEBHOOK = 10_015;

const THREAD_ARCHIVED = 50_083;

const THREAD_ALREADY_STARTED = 160_004;

const CODE_NAMES: ReadonlyMap<number, string> = new Map([
  [10_003, "unknown_channel"],
  [10_004, "unknown_guild"],
  [UNKNOWN_MESSAGE, "unknown_message"],
  [UNKNOWN_WEBHOOK, "unknown_webhook"],
  [30_007, "webhook_limit"],
  [30_058, "webhook_limit"],
  [40_067, "tag_required"],
  [50_001, "missing_access"],
  [50_006, "empty_message"],
  [50_013, "missing_permissions"],
  [50_035, "invalid_form_body"],
  [THREAD_ARCHIVED, "thread_archived"],
  [THREAD_ALREADY_STARTED, "thread_exists"],
  [160_005, "thread_locked"],
]);

const PEER_TERMINAL_CODES: ReadonlyArray<number> = [
  10_003,
  10_004,
  UNKNOWN_WEBHOOK,
  30_007,
  30_058,
  50_001,
  50_013,
];

const SETTLED_WHEN_MESSAGE_GONE: ReadonlyArray<DiscordOperation> = [
  "editWebhookMessage",
  "deleteWebhookMessage",
  "editBotMessage",
  "deleteBotMessage",
  "removeOwnReaction",
  "unpinMessage",
];

const isAnyOf =
  <A>(values: ReadonlyArray<A>) =>
  (value: A | null) =>
    value !== null && Array.contains(values, value);

const classifyRequestError = ({
  operation,
  reason,
  status,
  code,
  retryAfterMs = Duration.toMillis(DISCORD_DEFAULT_RETRY_AFTER),
}: DiscordRequestError) => {
  const name = pipe(
    Option.fromNullable(code),
    Option.filter((value) => value !== 0),
    Option.map((value) => CODE_NAMES.get(value) ?? `discord_${value}`),
    Option.orElse(() => Option.map(Option.fromNullable(status), (value) => `http_${value}`)),
    Option.getOrElse(() => "request_failed"),
  );

  return Match.value({ operation, reason, status, code }).pipe(
    Match.withReturnType<DiscordDeliveryFailure>(),
    Match.when({ reason: "rateLimited" }, () => ({ kind: "rateLimited", retryAfterMs })),
    Match.when({ code: UNKNOWN_MESSAGE, operation: isAnyOf(SETTLED_WHEN_MESSAGE_GONE) }, () => ({
      kind: "done",
      code: name,
    })),
    Match.when({ code: isAnyOf(PEER_TERMINAL_CODES) }, () => ({
      kind: "peerTerminal",
      code: name,
    })),
    Match.when({ reason: "unauthorized" }, () => ({ kind: "peerTerminal", code: "unauthorized" })),
    Match.when({ reason: "unavailable" }, () => ({ kind: "retryable", code: name })),
    Match.when({ status: 408 }, () => ({ kind: "retryable", code: name })),
    Match.orElse(() => ({ kind: "rowTerminal", code: name })),
  );
};

export const classifyDiscordDeliveryFailure = (error: DiscordError) =>
  Match.value(error).pipe(
    Match.withReturnType<DiscordDeliveryFailure>(),
    Match.tag("DiscordNotConfiguredError", () => ({
      kind: "peerTerminal",
      code: "not_configured",
    })),
    Match.tag("DiscordRequestError", classifyRequestError),
    Match.exhaustive,
  );

const hasDiscordCode = (expected: number) => (error: DiscordError) =>
  error instanceof DiscordRequestError && error.code === expected;

export const isDiscordArchivedThread = hasDiscordCode(THREAD_ARCHIVED);

export const isDiscordUnknownWebhook = hasDiscordCode(UNKNOWN_WEBHOOK);

export const isDiscordThreadAlreadyStarted = hasDiscordCode(THREAD_ALREADY_STARTED);
