import type { QueryClient } from "@tanstack/svelte-query";
import { SlackBotMissingError } from "@reintersect/effect/errors";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import { storyImportRow } from "$lib/components/chatImport/story/slackStoryFixtures";
import { DASHBOARD_URL } from "$lib/constants";
import SlackAnnounceStoryHarness from "./SlackAnnounceStoryHarness.svelte";

const ROW = { ...storyImportRow(), slackBotConnected: true };

const RECONNECT_LINE = "Reconnect Slack so Move to Reintersect can send your announcement.";

const ANNOUNCED_GENERAL = {
  importId: ROW.id,
  channelIds: ["general"],
  partnerChannelIds: [],
  text: "Hello",
};

type StoryOutcome = "not_in_channel" | "is_archived" | "restricted" | "failed";

const seedOutcome = (outcome: StoryOutcome) => (client: QueryClient) => {
  client.getMutationCache().build(
    client,
    { mutationKey: ["chatImport", "announce"] },
    {
      context: undefined,
      data: { results: [{ channelId: "general", outcome }] },
      error: null,
      failureCount: 0,
      failureReason: null,
      isPaused: false,
      status: "success",
      variables: ANNOUNCED_GENERAL,
      submittedAt: 1,
    },
  );
};

const seedBotMissing = (client: QueryClient) => {
  const error = Object.assign(new Error("Announcement failure"), {
    _tag: "EffectQueryFailure",
    failure: new SlackBotMissingError(),
  });

  client.getMutationCache().build(
    client,
    { mutationKey: ["chatImport", "announce"] },
    {
      context: undefined,
      data: undefined,
      error,
      failureCount: 1,
      failureReason: error,
      isPaused: false,
      status: "error",
      variables: ANNOUNCED_GENERAL,
      submittedAt: 1,
    },
  );
};

afterEach(cleanup);

describe("AnnouncePanel", () => {
  it("previews the message as the Move to Reintersect app, invite line last", () => {
    render(SlackAnnounceStoryHarness, { row: ROW });

    const preview = within(screen.getByRole("figure", { name: "What we'll send" }));

    expect(preview.getByText("general")).not.toBeNull();
    expect(preview.getByText("Move to Reintersect")).not.toBeNull();
    expect(preview.getByText("App")).not.toBeNull();
    expect(
      preview.getByText(/Check your work email for your invite, or sign in with it/),
    ).not.toBeNull();
    expect(preview.getByText(new URL("/", DASHBOARD_URL).toString())).not.toBeNull();
    expect(screen.queryByText("We add your invite link at the end.")).toBeNull();
  });

  it.each([
    [
      "not_in_channel",
      "Move to Reintersect can't send messages in #general. Pick another channel.",
    ],
    ["is_archived", "#general is archived in Slack. Pick another channel."],
    [
      "restricted",
      "Slack won't let Move to Reintersect send messages in #general. Pick another channel.",
    ],
  ] as const)("clears the channel after %s and holds Send", (outcome, line) => {
    render(SlackAnnounceStoryHarness, { row: ROW, seed: seedOutcome(outcome) });

    const trigger = screen.getByRole("combobox", { name: "Channel" });

    expect(screen.getByRole("alert").textContent?.trim()).toBe(line);
    expect(trigger.getAttribute("aria-invalid")).toBe("true");
    expect(trigger.getAttribute("aria-describedby")).toBe("slack-announce-channel-error");
    expect(screen.getByRole("button", { name: "Send and continue" })).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("takes a new pick after the failure, even the same channel once the admin joined it", async () => {
    render(SlackAnnounceStoryHarness, { row: ROW, seed: seedOutcome("not_in_channel") });

    const trigger = screen.getByRole("combobox", { name: "Channel" });

    await fireEvent.keyDown(trigger, { key: "Enter" });
    await fireEvent.pointerUp(await screen.findByRole("option", { name: "#eng" }));

    expect(trigger.textContent).toContain("#eng");
    expect(trigger.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();

    await fireEvent.keyDown(trigger, { key: "Enter" });
    await fireEvent.pointerUp(await screen.findByRole("option", { name: "#general" }));

    expect(trigger.textContent).toContain("#general");
    expect(screen.getByRole("button", { name: "Send and continue" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("keeps the channel after a failed send so the admin can try again", () => {
    render(SlackAnnounceStoryHarness, { row: ROW, seed: seedOutcome("failed") });

    expect(screen.getByRole("alert").textContent?.trim()).toBe(
      "Slack didn't take the message in #general. Try again.",
    );
    expect(
      screen.getByRole("combobox", { name: "Channel" }).getAttribute("aria-invalid"),
    ).toBeNull();
    expect(screen.getByRole("button", { name: "Send and continue" })).toHaveProperty(
      "disabled",
      false,
    );
  });

  it("asks for a Slack reconnect instead of the composer when the app has no token", () => {
    render(SlackAnnounceStoryHarness, { row: { ...ROW, slackBotConnected: false } });

    expect(screen.getByRole("status").textContent?.trim()).toBe(RECONNECT_LINE);
    expect(screen.getByRole("button", { name: "Reconnect Slack" })).toHaveProperty(
      "disabled",
      false,
    );
    expect(screen.getByRole("button", { name: "Skip" })).not.toBeNull();
    expect(screen.queryByRole("switch", { name: "Send an announcement" })).toBeNull();
    expect(screen.queryByRole("figure", { name: "What we'll send" })).toBeNull();
  });

  it("asks for a Slack reconnect when Slack refused the app on send", () => {
    render(SlackAnnounceStoryHarness, { row: ROW, seed: seedBotMissing });

    expect(screen.getByRole("status").textContent?.trim()).toBe(RECONNECT_LINE);
    expect(screen.queryByRole("button", { name: "Send and continue" })).toBeNull();
  });

  it("keeps the composer when there is no public channel for the app to post in", () => {
    const row = {
      ...ROW,
      slackBotConnected: false,
      groups: ROW.groups.map((group) => ({
        ...group,
        channels: group.channels.map((channel) => ({ ...channel, isPrivate: true })),
      })),
    };

    render(SlackAnnounceStoryHarness, { row });

    expect(screen.queryByText(RECONNECT_LINE)).toBeNull();
    expect(
      screen.getByText(
        "There's no public Slack channel we can send it to. You can continue without one.",
      ),
    ).not.toBeNull();
  });
});
