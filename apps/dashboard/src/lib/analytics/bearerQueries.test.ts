import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { bearerKeyRoot, isBearerKey, isExpectedBearerFailure } from "./bearerQueries";

const queryFailure = (tag: string) =>
  Object.assign(new Error("failed"), { _tag: "EffectQueryFailure", failure: { _tag: tag } });

describe("bearerKeyRoot", () => {
  it("names the root of keys that carry a token, key or invite id", () => {
    expect(bearerKeyRoot(["connect-view", "conn_1", "secret-key", "circle"])).toEqual(
      Option.some("connect-view"),
    );
    expect(bearerKeyRoot(["connectInvite", "token-1"])).toEqual(Option.some("connectInvite"));
    expect(bearerKeyRoot(["connect", "claimInvite"])).toEqual(Option.some("connect"));
    expect(bearerKeyRoot(["invite", "invite-1"])).toEqual(Option.some("invite"));
  });

  it("covers both chat channel pickers, whose keys carry the install nonce", () => {
    expect(bearerKeyRoot(["connectSlackChannels", "NONCE123"])).toEqual(
      Option.some("connectSlackChannels"),
    );
    expect(bearerKeyRoot(["connectDiscordChannels", "NONCE123"])).toEqual(
      Option.some("connectDiscordChannels"),
    );
    expect(isBearerKey(["connect", "chooseDiscordChannel"])).toBe(true);
  });

  it("covers the Discord import join link, whose keys carry the join token", () => {
    expect(bearerKeyRoot(["discordJoin", "join-token-1"])).toEqual(Option.some("discordJoin"));
    expect(bearerKeyRoot(["discordJoinPreview", "join-token-1", "user-1"])).toEqual(
      Option.some("discordJoinPreview"),
    );
    expect(isBearerKey(["discordJoin", "claim"])).toBe(true);
  });

  it("ignores ordinary and missing keys", () => {
    expect(bearerKeyRoot(["authContext"])).toEqual(Option.none());
    expect(bearerKeyRoot([])).toEqual(Option.none());
    expect(bearerKeyRoot(undefined)).toEqual(Option.none());
    expect(isBearerKey([{ connect: true }])).toBe(false);
  });
});

describe("isExpectedBearerFailure", () => {
  it.each([
    "ConnectLinkInvalidError",
    "ConnectInviteInvalidError",
    "ConnectConversionUnavailableError",
    "ConnectAlreadyConnectedError",
    "ConnectDiscordHandoffInvalidError",
    "SlackOAuthHandoffInvalidError",
    "RateLimitError",
    "NotFoundError",
  ])("treats %s as expected", (tag) => {
    expect(isExpectedBearerFailure(queryFailure(tag))).toBe(true);
  });

  it("keeps outages and defects reportable", () => {
    expect(isExpectedBearerFailure(queryFailure("ServiceUnavailable"))).toBe(false);
    expect(isExpectedBearerFailure(queryFailure("DbError"))).toBe(false);
    expect(isExpectedBearerFailure(new Error("boom"))).toBe(false);
  });
});
