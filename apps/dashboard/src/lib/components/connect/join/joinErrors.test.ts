import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  inviteInvalidReason,
  isDiscordSessionExpired,
  isSlackSessionExpired,
  joinFailureLine,
} from "./joinErrors";

const failure = (error: Record<string, unknown>) => ({
  _tag: "EffectQueryFailure",
  failure: error,
});

const line = (error: unknown) =>
  joinFailureLine({
    error,
    fallback: m.connect_join_picker_choose_failed,
    alreadyConnected: m.connect_join_slack_already_connected,
  });

describe("inviteInvalidReason", () => {
  it.each(["expired", "consumed", "unknown"] as const)("reads the %s reason", (reason) => {
    expect(
      inviteInvalidReason(failure({ _tag: "ConnectInviteInvalidError", reason })),
    ).toStrictEqual(Option.some(reason));
  });

  it("ignores transient failures and non-envelope errors", () => {
    expect(inviteInvalidReason(failure({ _tag: "DbError" }))).toStrictEqual(Option.none());
    expect(inviteInvalidReason(new Error("offline"))).toStrictEqual(Option.none());
    expect(inviteInvalidReason(null)).toStrictEqual(Option.none());
  });
});

describe("joinFailureLine", () => {
  it("reads the tagged failure inside the query envelope", () => {
    expect(line(failure({ _tag: "ConnectInviteInvalidError", reason: "consumed" }))).toBe(
      m.connect_join_invalid_consumed(),
    );
    expect(line(failure({ _tag: "ConnectSlackChannelUnavailableError", reason: "archived" }))).toBe(
      m.connect_join_channel_archived(),
    );
    expect(line(failure({ _tag: "ConnectAlreadyConnectedError" }))).toBe(
      m.connect_join_slack_already_connected(),
    );
  });

  it("falls back for unknown tags and raw errors without leaking them", () => {
    expect(line(failure({ _tag: "DbError", message: "relation missing" }))).toBe(
      m.connect_join_picker_choose_failed(),
    );
    expect(line(new Error("Failed to fetch"))).toBe(m.connect_join_picker_choose_failed());
  });
});

describe("isSlackSessionExpired", () => {
  it("recognises an expired Slack install handoff", () => {
    expect(isSlackSessionExpired(failure({ _tag: "SlackOAuthHandoffInvalidError" }))).toBe(true);
  });

  it("ignores other failures and raw errors", () => {
    expect(isSlackSessionExpired(failure({ _tag: "ConnectSlackInstallationRevokedError" }))).toBe(
      false,
    );
    expect(isSlackSessionExpired(new Error("Failed to fetch"))).toBe(false);
    expect(isSlackSessionExpired(undefined)).toBe(false);
  });
});

describe("isDiscordSessionExpired", () => {
  it("recognises an expired Discord install handoff", () => {
    expect(isDiscordSessionExpired(failure({ _tag: "ConnectDiscordHandoffInvalidError" }))).toBe(
      true,
    );
  });

  it("ignores the Slack handoff, other failures and raw errors", () => {
    expect(isDiscordSessionExpired(failure({ _tag: "SlackOAuthHandoffInvalidError" }))).toBe(false);
    expect(
      isDiscordSessionExpired(failure({ _tag: "ConnectDiscordInstallationRevokedError" })),
    ).toBe(false);
    expect(isDiscordSessionExpired(new Error("Failed to fetch"))).toBe(false);
  });
});
