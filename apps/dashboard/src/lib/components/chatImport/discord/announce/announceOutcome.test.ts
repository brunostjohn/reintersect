import {
  DiscordAnnounceChannelGoneError,
  DiscordAnnounceMissingAccessError,
} from "@reintersect/backend/client";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { discordAnnounceOutcome } from "./announceOutcome";

const VARIABLES = { importId: "import-1", channelId: "general", text: "Hi everyone" };

const PERMALINK = "https://discord.com/channels/1/2/3";

const failure = (cause: object) =>
  Object.assign(new Error("announce failed"), { _tag: "EffectQueryFailure", failure: cause });

const latest = (
  status: "idle" | "pending" | "success" | "error",
  data?: unknown,
  error?: unknown,
) => Option.some({ status, variables: VARIABLES, data, error });

describe("discordAnnounceOutcome", () => {
  it("is idle before anything was sent", () => {
    expect(
      discordAnnounceOutcome({ announced: false, permalink: null, latest: Option.none() }),
    ).toEqual({ kind: "idle", channelId: Option.none() });
  });

  it("reads a recorded announcement from the row", () => {
    expect(
      discordAnnounceOutcome({ announced: true, permalink: PERMALINK, latest: Option.none() }),
    ).toEqual({ kind: "sent", channelId: Option.none(), messageUrl: Option.some(PERMALINK) });
  });

  it("keeps sending while the row already holds the claim", () => {
    expect(
      discordAnnounceOutcome({ announced: true, permalink: null, latest: latest("pending") }),
    ).toEqual({ kind: "sending", channelId: Option.some("general") });
  });

  it("takes the message link from the send result", () => {
    expect(
      discordAnnounceOutcome({
        announced: false,
        permalink: null,
        latest: latest("success", { messageUrl: Option.some(PERMALINK) }),
      }),
    ).toEqual({
      kind: "sent",
      channelId: Option.some("general"),
      messageUrl: Option.some(PERMALINK),
    });
  });

  it("falls back to the recorded permalink when the result has no link", () => {
    expect(
      discordAnnounceOutcome({
        announced: true,
        permalink: PERMALINK,
        latest: latest("success", { messageUrl: Option.none() }),
      }),
    ).toEqual({
      kind: "sent",
      channelId: Option.some("general"),
      messageUrl: Option.some(PERMALINK),
    });
  });

  it("names the channel the bot could not post in", () => {
    expect(
      discordAnnounceOutcome({
        announced: false,
        permalink: null,
        latest: latest("error", undefined, failure(new DiscordAnnounceMissingAccessError())),
      }),
    ).toEqual({ kind: "missingAccess", channelId: Option.some("general") });
  });

  it("tells a deleted channel apart", () => {
    expect(
      discordAnnounceOutcome({
        announced: false,
        permalink: null,
        latest: latest("error", undefined, failure(new DiscordAnnounceChannelGoneError())),
      }).kind,
    ).toBe("channelGone");
  });

  it("treats any other failure as retryable", () => {
    expect(
      discordAnnounceOutcome({
        announced: true,
        permalink: null,
        latest: latest("error", undefined, new Error("network")),
      }),
    ).toEqual({ kind: "failed", channelId: Option.some("general") });
  });
});
