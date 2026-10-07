import { describe, expect, it } from "@effect/vitest";
import {
  type DiscordError,
  DiscordNotConfiguredError,
  type DiscordOperation,
  DiscordRequestError,
  type DiscordRequestReason,
} from "#errors/discord";
import {
  classifyDiscordDeliveryFailure,
  isDiscordArchivedThread,
  isDiscordThreadAlreadyStarted,
  isDiscordUnknownWebhook,
} from "./classify";

interface RequestErrorOptions {
  readonly reason: DiscordRequestReason;
  readonly status: number | null;
  readonly code: number | null;
  readonly operation?: DiscordOperation;
}

const requestError = ({ operation = "executeWebhook", ...rest }: RequestErrorOptions) =>
  new DiscordRequestError({ operation, ...rest });

describe("classifyDiscordDeliveryFailure", () => {
  it("pauses for a rate limit by the time Discord asked for", () => {
    const limited = new DiscordRequestError({
      operation: "executeWebhook",
      reason: "rateLimited",
      status: 429,
      code: null,
      retryAfterMs: 90_000,
    });

    expect(classifyDiscordDeliveryFailure(limited)).toEqual({
      kind: "rateLimited",
      retryAfterMs: 90_000,
    });
  });

  it("falls back to a minute when a rate limit carries no wait", () => {
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ reason: "rateLimited", status: 429, code: null }),
      ),
    ).toEqual({ kind: "rateLimited", retryAfterMs: 60_000 });
  });

  it.each([
    { code: 10_003, status: 404, reason: "notFound", name: "unknown_channel" },
    { code: 10_004, status: 404, reason: "notFound", name: "unknown_guild" },
    { code: 10_015, status: 404, reason: "notFound", name: "unknown_webhook" },
    { code: 50_001, status: 403, reason: "forbidden", name: "missing_access" },
    { code: 50_013, status: 403, reason: "forbidden", name: "missing_permissions" },
    { code: 30_007, status: 400, reason: "invalidRequest", name: "webhook_limit" },
    { code: 30_058, status: 400, reason: "invalidRequest", name: "webhook_limit" },
  ] as const)("pauses the peer on Discord code $code", ({ name, ...error }) => {
    expect(classifyDiscordDeliveryFailure(requestError(error))).toEqual({
      kind: "peerTerminal",
      code: name,
    });
  });

  it("pauses the peer when the bot token is rejected or Connect is not configured", () => {
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ reason: "unauthorized", status: 401, code: 0 }),
      ),
    ).toEqual({ kind: "peerTerminal", code: "unauthorized" });
    expect(
      classifyDiscordDeliveryFailure(
        new DiscordNotConfiguredError({ credential: "connectBotToken" }),
      ),
    ).toEqual({ kind: "peerTerminal", code: "not_configured" });
  });

  it.each([
    { code: 50_035, name: "invalid_form_body" },
    { code: 40_067, name: "tag_required" },
    { code: 160_005, name: "thread_locked" },
    { code: 50_006, name: "empty_message" },
    { code: 50_083, name: "thread_archived" },
    { code: 160_004, name: "thread_exists" },
    { code: 30_010, name: "discord_30010" },
  ] as const)("drops the row on Discord code $code", ({ code, name }) => {
    expect(
      classifyDiscordDeliveryFailure(requestError({ reason: "invalidRequest", status: 400, code })),
    ).toEqual({ kind: "rowTerminal", code: name });
  });

  it("drops the row on a client error without a Discord code", () => {
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ reason: "forbidden", status: 403, code: null }),
      ),
    ).toEqual({ kind: "rowTerminal", code: "http_403" });
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ reason: "invalidRequest", status: null, code: null }),
      ),
    ).toEqual({ kind: "rowTerminal", code: "request_failed" });
  });

  it.each([
    "editWebhookMessage",
    "deleteWebhookMessage",
    "editBotMessage",
    "deleteBotMessage",
    "removeOwnReaction",
    "unpinMessage",
  ] as const)("treats a message that is already gone as done for %s", (operation) => {
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ operation, reason: "notFound", status: 404, code: 10_008 }),
      ),
    ).toEqual({ kind: "done", code: "unknown_message" });
  });

  it.each(["addOwnReaction", "startThreadFromMessage", "pinMessage"] as const)(
    "drops the row when %s targets a message that is gone",
    (operation) => {
      expect(
        classifyDiscordDeliveryFailure(
          requestError({ operation, reason: "notFound", status: 404, code: 10_008 }),
        ),
      ).toEqual({ kind: "rowTerminal", code: "unknown_message" });
    },
  );

  it("retries server errors, timeouts and network failures", () => {
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ reason: "unavailable", status: 502, code: null }),
      ),
    ).toEqual({ kind: "retryable", code: "http_502" });
    expect(
      classifyDiscordDeliveryFailure(requestError({ reason: "unavailable", status: 500, code: 0 })),
    ).toEqual({ kind: "retryable", code: "http_500" });
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ reason: "invalidRequest", status: 408, code: null }),
      ),
    ).toEqual({ kind: "retryable", code: "http_408" });
    expect(
      classifyDiscordDeliveryFailure(
        requestError({ reason: "unavailable", status: null, code: null }),
      ),
    ).toEqual({ kind: "retryable", code: "request_failed" });
  });
});

describe("Discord failure signals", () => {
  const archived: DiscordError = requestError({
    reason: "invalidRequest",
    status: 400,
    code: 50_083,
  });
  const unknownWebhook: DiscordError = requestError({
    reason: "notFound",
    status: 404,
    code: 10_015,
  });
  const notConfigured: DiscordError = new DiscordNotConfiguredError({
    credential: "connectBotToken",
  });

  it("signals an archived thread only for Discord code 50083", () => {
    expect(isDiscordArchivedThread(archived)).toBe(true);
    expect(isDiscordArchivedThread(unknownWebhook)).toBe(false);
    expect(isDiscordArchivedThread(notConfigured)).toBe(false);
  });

  it("signals a webhook that needs re-creating only for Discord code 10015", () => {
    expect(isDiscordUnknownWebhook(unknownWebhook)).toBe(true);
    expect(isDiscordUnknownWebhook(archived)).toBe(false);
    expect(isDiscordUnknownWebhook(notConfigured)).toBe(false);
  });

  it("signals a message that already has a thread only for Discord code 160004", () => {
    const started: DiscordError = requestError({
      operation: "startThreadFromMessage",
      reason: "invalidRequest",
      status: 400,
      code: 160_004,
    });

    expect(isDiscordThreadAlreadyStarted(started)).toBe(true);
    expect(isDiscordThreadAlreadyStarted(archived)).toBe(false);
  });
});
