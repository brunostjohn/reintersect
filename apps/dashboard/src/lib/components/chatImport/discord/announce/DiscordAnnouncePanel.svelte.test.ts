import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DiscordAnnounceStoryHarness from "./DiscordAnnounceStoryHarness.svelte";
import {
  SEED_CHANNEL_GONE,
  SEED_FAILED,
  SEED_MISSING_ACCESS,
  SEED_SENT,
  STORY_DISCORD_CHANNELS,
  STORY_DISCORD_PERMALINK,
  STORY_DISCORD_SENT_ROW,
  storyDiscordRow,
} from "./discordAnnounceStoryFixtures";

const ROW = storyDiscordRow();

const spyActions = () => ({ announceDiscord: vi.fn(), skipDiscordAnnouncement: vi.fn() });

afterEach(cleanup);

describe("DiscordAnnouncePanel", () => {
  it("sends the prefilled message to the general channel", async () => {
    const actions = spyActions();

    render(DiscordAnnounceStoryHarness, { row: ROW, channels: STORY_DISCORD_CHANNELS, actions });

    const message = screen.getByRole("textbox", { name: "Message" });

    expect(message).toHaveProperty("value", expect.stringContaining("we'll talk in Acme"));

    await fireEvent.click(screen.getByRole("button", { name: "Send to #general" }));

    expect(actions.announceDiscord).toHaveBeenCalledWith({
      importId: ROW.id,
      channelId: "general",
      text: expect.stringContaining("Hi everyone, we're moving from Discord to Reintersect."),
    });
  });

  it("previews the edited message from the bot with the join button", async () => {
    const actions = spyActions();

    render(DiscordAnnounceStoryHarness, { row: ROW, channels: STORY_DISCORD_CHANNELS, actions });

    await fireEvent.input(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "  We're on Reintersect now.  " },
    });

    const preview = within(screen.getByRole("figure", { name: "Preview" }));

    expect(preview.getByText("Move to Reintersect")).not.toBeNull();
    expect(preview.getByText("App")).not.toBeNull();
    expect(preview.getByText("We're on Reintersect now.", { exact: false })).not.toBeNull();
    expect(preview.getByText("Join on Reintersect")).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Send to #general" }));

    expect(actions.announceDiscord).toHaveBeenCalledWith({
      importId: ROW.id,
      channelId: "general",
      text: "We're on Reintersect now.",
    });
  });

  it("holds Send while the message is empty", async () => {
    render(DiscordAnnounceStoryHarness, {
      row: ROW,
      channels: STORY_DISCORD_CHANNELS,
      actions: spyActions(),
    });

    await fireEvent.input(screen.getByRole("textbox", { name: "Message" }), {
      target: { value: "   " },
    });

    expect(screen.getByRole("button", { name: "Send to #general" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("skips the announcement", async () => {
    const actions = spyActions();

    render(DiscordAnnounceStoryHarness, { row: ROW, channels: STORY_DISCORD_CHANNELS, actions });

    await fireEvent.click(screen.getByRole("button", { name: "Skip" }));

    expect(actions.skipDiscordAnnouncement).toHaveBeenCalledWith(ROW.id);
  });

  it.each([
    [SEED_MISSING_ACCESS, "The bot can't post in #general. Pick another channel."],
    [SEED_CHANNEL_GONE, "Discord can't find #general anymore. Pick another channel."],
  ])("clears a channel the bot can't post in and holds Send", (seed, line) => {
    render(DiscordAnnounceStoryHarness, {
      row: ROW,
      channels: STORY_DISCORD_CHANNELS,
      actions: spyActions(),
      seed,
    });

    expect(screen.getByRole("alert").textContent?.trim()).toBe(line);
    expect(screen.getByRole("combobox", { name: "Channel" }).getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(screen.queryByRole("button", { name: "Send to #general" })).toBeNull();
    expect(screen.getByRole("button", { name: "Send announcement" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("keeps the channel after a failed send so the admin can try again", () => {
    render(DiscordAnnounceStoryHarness, {
      row: ROW,
      channels: STORY_DISCORD_CHANNELS,
      actions: spyActions(),
      seed: SEED_FAILED,
    });

    expect(screen.getByRole("alert").textContent?.trim()).toBe(
      "Discord didn't take the message in #general. Try again.",
    );
    expect(screen.getByRole("button", { name: "Send to #general" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("offers to load the channels again", () => {
    const actions = spyActions();

    render(DiscordAnnounceStoryHarness, { row: ROW, channelsState: "error", actions });

    expect(screen.getByRole("alert").textContent).toContain(
      "We couldn't load your Discord channels",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toHaveProperty("disabled", false);
    expect(screen.getByRole("button", { name: "Skip" })).not.toBeNull();
  });

  it("links the posted message once it is sent", async () => {
    const onContinue = vi.fn();

    render(DiscordAnnounceStoryHarness, {
      row: STORY_DISCORD_SENT_ROW,
      channels: STORY_DISCORD_CHANNELS,
      actions: spyActions(),
      seed: SEED_SENT,
      onContinue,
    });

    expect(screen.getByText("Posted in #general.")).not.toBeNull();
    expect(
      screen.getByRole("link", { name: /Open the message in Discord/ }).getAttribute("href"),
    ).toBe(STORY_DISCORD_PERMALINK);

    await fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("holds Continue until the sent announcement synchronizes the next step", async () => {
    const onContinue = vi.fn();
    const view = render(DiscordAnnounceStoryHarness, {
      row: ROW,
      channels: STORY_DISCORD_CHANNELS,
      actions: spyActions(),
      seed: SEED_SENT,
      onContinue,
    });

    expect(screen.getByText("Posted in #general.")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", true);

    await view.rerender({ row: STORY_DISCORD_SENT_ROW });

    expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", false);
    await fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it("lets the admin continue when no channel can take the message", async () => {
    const actions = spyActions();

    render(DiscordAnnounceStoryHarness, { row: ROW, actions });

    expect(screen.getByText(/There's no channel the bot can post in/)).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(actions.skipDiscordAnnouncement).toHaveBeenCalledWith(ROW.id);
  });

  it("summarises a posted announcement while reviewing", () => {
    render(DiscordAnnounceStoryHarness, {
      row: STORY_DISCORD_SENT_ROW,
      channels: STORY_DISCORD_CHANNELS,
      actions: spyActions(),
      reviewing: true,
    });

    expect(screen.getByText("Posted in #general.")).not.toBeNull();
    expect(
      screen.getByRole("link", { name: /Open the message in Discord/ }).getAttribute("href"),
    ).toBe(STORY_DISCORD_PERMALINK);
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
