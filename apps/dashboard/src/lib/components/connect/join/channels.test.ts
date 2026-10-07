import type { SlackInstallChannel } from "./types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { channelPickerDoneCopy, pickerChannels } from "./channels";

const channel = (
  name: string,
  overrides: Partial<SlackInstallChannel> = {},
): SlackInstallChannel => ({
  id: `C${name.toUpperCase()}`,
  name,
  isPrivate: false,
  isMember: false,
  ...overrides,
});

const CHANNELS = [
  channel("random"),
  channel("rocicorp-shared", { isMember: true }),
  channel("General"),
  channel("vendor-ops", { isMember: true, isPrivate: true }),
];

describe("pickerChannels", () => {
  it("lists channels the app is already in first, then by name", () => {
    expect(pickerChannels(CHANNELS, "").map(({ name }) => name)).toStrictEqual([
      "rocicorp-shared",
      "vendor-ops",
      "General",
      "random",
    ]);
  });

  it("filters case-insensitively and ignores a leading hash", () => {
    expect(pickerChannels(CHANNELS, "  #GEN ").map(({ name }) => name)).toStrictEqual(["General"]);
  });

  it("returns nothing when no channel matches", () => {
    expect(pickerChannels(CHANNELS, "billing")).toStrictEqual([]);
  });
});

describe("channelPickerDoneCopy", () => {
  it("keeps the Slack screen and names Slack for the read-only link", () => {
    expect(
      channelPickerDoneCopy({ place: { provider: "slack" }, channel: "rocicorp-shared" }),
    ).toStrictEqual({
      title: m.connect_join_done_title(),
      body: m.connect_join_done_body({ channel: "rocicorp-shared" }),
      next: undefined,
      readOnlyHint: m.connect_join_done_read_only_hint(),
    });
  });

  it.each(["text", "announcement"] as const)(
    "explains a Discord %s channel in thread terms",
    (kind) => {
      expect(
        channelPickerDoneCopy({ place: { provider: "discord", kind }, channel: "acme-shared" }),
      ).toStrictEqual({
        title: m.connect_discord_done_title(),
        body: m.connect_discord_done_body({ channel: "acme-shared" }),
        next: m.connect_discord_done_next(),
        readOnlyHint: m.connect_discord_done_read_only_hint(),
      });
    },
  );

  it.each(["forum", "media"] as const)("explains a Discord %s in post terms", (kind) => {
    expect(
      channelPickerDoneCopy({ place: { provider: "discord", kind }, channel: "Support" }),
    ).toStrictEqual({
      title: m.connect_discord_done_title(),
      body: m.connect_discord_done_body_forum({ channel: "Support" }),
      next: m.connect_discord_done_next_forum(),
      readOnlyHint: m.connect_discord_done_read_only_hint(),
    });
  });
});
