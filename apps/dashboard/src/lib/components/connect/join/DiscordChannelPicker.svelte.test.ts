import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { Option } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import DiscordChannelPicker from "./DiscordChannelPicker.svelte";
import {
  STORY_DISCORD_CATEGORIES,
  STORY_DISCORD_FORUM,
  STORY_DISCORD_INSTALLATION,
  STORY_DISCORD_TEXT,
  STORY_FORUM_TAGS,
} from "./discordJoinStoryFixtures";

const renderPicker = () => {
  const onchoose = vi.fn();

  render(DiscordChannelPicker, {
    props: {
      installation: STORY_DISCORD_INSTALLATION,
      categories: STORY_DISCORD_CATEGORIES,
      onretry: vi.fn(),
      onchoose,
    },
  });

  return { onchoose };
};

const radio = (name: RegExp | string) => screen.getByRole<HTMLInputElement>("radio", { name });

const confirm = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: m.connect_join_picker_confirm() });

afterEach(() => {
  cleanup();
});

describe("the Discord channel picker", () => {
  it("shows blocked channels with their fix hint but never lets them be picked", () => {
    renderPicker();

    expect(radio(/channel partners/u).disabled).toBe(true);
    expect(
      screen.getByText(
        m.connect_discord_picker_missing_permission({
          permission: m.connect_discord_permission_manage_webhooks(),
        }),
      ),
    ).not.toBeNull();
    expect(radio(/vendor-sync/u).disabled).toBe(true);
    expect(screen.getByText(m.connect_discord_picker_connected_elsewhere())).not.toBeNull();
  });

  it("connects a text channel without a tag", async () => {
    const { onchoose } = renderPicker();

    expect(confirm().disabled).toBe(true);

    await fireEvent.click(radio(new RegExp(STORY_DISCORD_TEXT.name, "u")));
    await fireEvent.click(confirm());

    expect(onchoose).toHaveBeenCalledExactlyOnceWith({
      channelId: STORY_DISCORD_TEXT.id,
      kind: "text",
      defaultTagId: Option.none(),
    });
  });

  it("holds Connect until a forum that requires a tag gets one, offering only usable tags", async () => {
    const { onchoose } = renderPicker();
    const [, bug] = STORY_FORUM_TAGS;

    await fireEvent.click(radio(/^Forum Support/u));

    expect(screen.getByText(m.connect_discord_picker_tag_required_label())).not.toBeNull();
    expect(screen.queryByRole("radio", { name: "Staff answer" })).toBeNull();
    expect(screen.queryByRole("radio", { name: m.connect_discord_picker_no_tag() })).toBeNull();
    expect(confirm().disabled).toBe(true);

    await fireEvent.click(radio("Bug report"));
    await fireEvent.click(confirm());

    expect(onchoose).toHaveBeenCalledExactlyOnceWith({
      channelId: STORY_DISCORD_FORUM.id,
      kind: "forum",
      defaultTagId: Option.fromNullable(bug?.id),
    });
  });

  it("drops the tag when another channel is picked", async () => {
    renderPicker();

    await fireEvent.click(radio(/^Forum Support/u));
    await fireEvent.click(radio("Question"));
    await fireEvent.click(radio(/^Forum Ideas/u));

    expect(radio(m.connect_discord_picker_no_tag()).checked).toBe(true);
  });

  it("filters by name and keeps the category label", async () => {
    renderPicker();

    await fireEvent.input(
      screen.getByRole("searchbox", { name: m.connect_join_picker_search_placeholder() }),
      { target: { value: "#ide" } },
    );

    expect(screen.getByText("Help")).not.toBeNull();
    expect(screen.queryByText("Partners")).toBeNull();
    expect(screen.getAllByRole("radio").length).toBe(1);
  });
});
