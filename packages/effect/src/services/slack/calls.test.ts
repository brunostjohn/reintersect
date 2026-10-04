import type { SlackDeliveryFailure } from "./types";
import { describe, expect, it } from "@effect/vitest";
import {
  SlackApiError,
  SlackHttpStatusCause,
  SlackPlatformCause,
  SlackRequestCause,
} from "#errors/slack";
import { classifyDeliveryFailure } from "./calls";

const platform = (code: string) =>
  new SlackApiError({ operation: "chatPostMessage", cause: new SlackPlatformCause({ code }) });

const httpStatus = (status: number) =>
  new SlackApiError({ operation: "chatPostMessage", cause: new SlackHttpStatusCause({ status }) });

describe("classifyDeliveryFailure", () => {
  it.each(["invalid_arguments", "invalid_metadata_format", "restricted_action", "forbidden"])(
    "never retries the unlisted platform code %s",
    (code) => {
      expect(classifyDeliveryFailure(platform(code))).toEqual({ kind: "rowTerminal", code });
    },
  );

  it.each(["internal_error", "fatal_error", "service_unavailable", "request_timeout"])(
    "retries the transient platform code %s",
    (code) => {
      expect(classifyDeliveryFailure(platform(code))).toEqual({ kind: "retryable", code });
    },
  );

  it.each([
    "invalid_auth",
    "token_revoked",
    "account_inactive",
    "channel_not_found",
    "is_archived",
    "not_in_channel",
    "missing_scope",
  ])("pauses the peer on %s", (code) => {
    expect(classifyDeliveryFailure(platform(code))).toEqual({ kind: "peerTerminal", code });
  });

  it("paces a ratelimited platform answer without charging an attempt", () => {
    expect(classifyDeliveryFailure(platform("ratelimited"))).toEqual({
      kind: "rateLimited",
      retryAfterMs: 60_000,
    });
  });

  it.each<[number, SlackDeliveryFailure]>([
    [500, { kind: "retryable", code: "http_500" }],
    [503, { kind: "retryable", code: "http_503" }],
    [408, { kind: "retryable", code: "http_408" }],
    [400, { kind: "rowTerminal", code: "http_400" }],
    [413, { kind: "rowTerminal", code: "http_413" }],
  ])("classifies HTTP %i", (status, expected) => {
    expect(classifyDeliveryFailure(httpStatus(status))).toEqual(expected);
  });

  it("retries a transport timeout", () => {
    const timeout = new SlackApiError({
      operation: "chatPostMessage",
      cause: new SlackRequestCause({ message: "timeout of 30000ms exceeded" }),
    });

    expect(classifyDeliveryFailure(timeout)).toEqual({ kind: "retryable", code: "request_failed" });
  });
});
