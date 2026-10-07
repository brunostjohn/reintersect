import type { DiscordInstallCategory, DiscordInstallChannel } from "./types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  discordChannelHint,
  discordChoice,
  discordPickerCategories,
  discordUsableTags,
} from "./discordChannels";

const channel = (
  name: string,
  overrides: Partial<DiscordInstallChannel> = {},
): DiscordInstallChannel => ({
  id: `1${name.length}0${name.charCodeAt(0)}`,
  name,
  kind: "text",
  private: false,
  missing: [],
  requireTag: false,
  tags: [],
  connectedElsewhere: false,
  ...overrides,
});

const MODERATED_TAG = { id: "202", name: "Announcement", moderated: true };

const TAGS = [
  { id: "201", name: "Question", moderated: false },
  MODERATED_TAG,
  { id: "203", name: "Bug", moderated: false },
];

const FORUM = channel("support", { kind: "forum", requireTag: true, tags: TAGS });

const CATEGORIES: ReadonlyArray<DiscordInstallCategory> = [
  { id: null, name: null, channels: [channel("welcome"), channel("rules")] },
  {
    id: "900",
    name: "Partners",
    channels: [channel("acme-shared"), channel("Acme Launch", { kind: "announcement" })],
  },
  { id: "901", name: "Help", channels: [FORUM] },
];

const names = (categories: ReadonlyArray<DiscordInstallCategory>) =>
  categories.map((category) => [category.name, category.channels.map(({ name }) => name)]);

describe("discordPickerCategories", () => {
  it("keeps Discord's category and channel order", () => {
    expect(names(discordPickerCategories(CATEGORIES, ""))).toStrictEqual([
      [null, ["welcome", "rules"]],
      ["Partners", ["acme-shared", "Acme Launch"]],
      ["Help", ["support"]],
    ]);
  });

  it("filters names case-insensitively, ignores a leading hash and drops empty categories", () => {
    expect(names(discordPickerCategories(CATEGORIES, "  #ACME "))).toStrictEqual([
      ["Partners", ["acme-shared", "Acme Launch"]],
    ]);
  });

  it("returns nothing when no channel matches", () => {
    expect(discordPickerCategories(CATEGORIES, "billing")).toStrictEqual([]);
  });
});

describe("discordChannelHint", () => {
  it("leaves a usable channel without a hint", () => {
    expect(discordChannelHint(channel("general"))).toStrictEqual(Option.none());
    expect(discordChannelHint(FORUM)).toStrictEqual(Option.none());
  });

  it("says a channel is connected to another circle before anything else", () => {
    expect(
      discordChannelHint(
        channel("general", { connectedElsewhere: true, missing: ["ManageWebhooks"] }),
      ),
    ).toStrictEqual(Option.some(m.connect_discord_picker_connected_elsewhere()));
  });

  it.each([
    ["SendMessages", m.connect_discord_permission_send_messages()],
    ["SendMessagesInThreads", m.connect_discord_permission_send_messages_in_threads()],
    ["CreatePublicThreads", m.connect_discord_permission_create_public_threads()],
    ["ReadMessageHistory", m.connect_discord_permission_read_message_history()],
    ["AddReactions", m.connect_discord_permission_add_reactions()],
    ["ManageWebhooks", m.connect_discord_permission_manage_webhooks()],
    ["EmbedLinks", m.connect_discord_permission_embed_links()],
    ["PinMessages", m.connect_discord_permission_pin_messages()],
  ] as const)("names a missing %s in plain words", (permission, label) => {
    expect(discordChannelHint(channel("general", { missing: [permission] }))).toStrictEqual(
      Option.some(m.connect_discord_picker_missing_permission({ permission: label })),
    );
  });

  it("uses Discord's forum names for posting permissions", () => {
    expect(
      discordChannelHint(channel("support", { kind: "forum", missing: ["SendMessages"] })),
    ).toStrictEqual(
      Option.some(
        m.connect_discord_picker_missing_permission({
          permission: m.connect_discord_permission_create_posts(),
        }),
      ),
    );
    expect(
      discordChannelHint(channel("gallery", { kind: "media", missing: ["SendMessagesInThreads"] })),
    ).toStrictEqual(
      Option.some(
        m.connect_discord_picker_missing_permission({
          permission: m.connect_discord_permission_send_messages_in_posts(),
        }),
      ),
    );
  });

  it("names the first missing permission and counts the rest", () => {
    expect(
      discordChannelHint(
        channel("general", { missing: ["ManageWebhooks", "PinMessages", "EmbedLinks"] }),
      ),
    ).toStrictEqual(
      Option.some(
        m.connect_discord_picker_missing_permissions({
          permission: m.connect_discord_permission_manage_webhooks(),
          count: 2,
        }),
      ),
    );
  });

  it("blocks a forum that requires a tag when every tag is for moderators", () => {
    expect(
      discordChannelHint(
        channel("news", { kind: "forum", requireTag: true, tags: [MODERATED_TAG] }),
      ),
    ).toStrictEqual(Option.some(m.connect_discord_picker_no_usable_tag()));
  });
});

describe("discordUsableTags", () => {
  it("offers only tags Reintersect can apply, and only in forums", () => {
    expect(discordUsableTags(FORUM).map(({ name }) => name)).toStrictEqual(["Question", "Bug"]);
    expect(discordUsableTags(channel("general", { tags: TAGS }))).toStrictEqual([]);
  });
});

describe("discordChoice", () => {
  it("chooses a text channel without a tag", () => {
    const general = channel("general");

    expect(discordChoice({ channel: general, tagId: undefined })).toStrictEqual(
      Option.some({ channelId: general.id, kind: "text", defaultTagId: Option.none() }),
    );
  });

  it("waits for a tag on a forum that requires one", () => {
    expect(discordChoice({ channel: FORUM, tagId: undefined })).toStrictEqual(Option.none());
    expect(discordChoice({ channel: FORUM, tagId: "202" })).toStrictEqual(Option.none());
    expect(discordChoice({ channel: FORUM, tagId: "203" })).toStrictEqual(
      Option.some({ channelId: FORUM.id, kind: "forum", defaultTagId: Option.some("203") }),
    );
  });

  it("keeps an optional tag on a forum that doesn't require one", () => {
    const ideas = channel("ideas", { kind: "forum", tags: TAGS });

    expect(discordChoice({ channel: ideas, tagId: "201" })).toStrictEqual(
      Option.some({ channelId: ideas.id, kind: "forum", defaultTagId: Option.some("201") }),
    );
    expect(discordChoice({ channel: ideas, tagId: undefined })).toStrictEqual(
      Option.some({ channelId: ideas.id, kind: "forum", defaultTagId: Option.none() }),
    );
  });

  it("refuses a blocked channel", () => {
    expect(
      discordChoice({
        channel: channel("general", { connectedElsewhere: true }),
        tagId: undefined,
      }),
    ).toStrictEqual(Option.none());
    expect(
      discordChoice({
        channel: channel("general", { missing: ["AddReactions"] }),
        tagId: undefined,
      }),
    ).toStrictEqual(Option.none());
  });
});
