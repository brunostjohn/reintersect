import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import JoinLandingHost from "./JoinLandingHost.test.svelte";
import {
  STORY_CHAT_ONLY_INVITE,
  STORY_DISCORD_INVITE,
  STORY_DISCORD_ONLY_INVITE,
  STORY_NORTHWIND_INVITE,
  STORY_SLACK_ONLY_INVITE,
} from "./joinStoryFixtures";

const REINTERSECT_HREF = "https://app.reintersect.test/connect/join/invite_token-1/reintersect";

const ACTIONS = '[data-testid^="connect-join-use"], [data-testid^="connect-join-add"]';

const actions = () =>
  Array.from(document.querySelectorAll(ACTIONS), (element) => ({
    testId: element.getAttribute("data-testid"),
    signal: element.classList.contains("bg-brand-600"),
  }));

const signalled = () =>
  actions()
    .filter(({ signal }) => signal)
    .map(({ testId }) => testId);

const renderLanding = (props: Partial<ComponentProps<typeof JoinLandingHost>> = {}) => {
  const onadd = vi.fn();
  const onretry = vi.fn();

  render(JoinLandingHost, {
    props: {
      invite: STORY_NORTHWIND_INVITE,
      reintersectHref: REINTERSECT_HREF,
      onadd,
      onretry,
      ...props,
    },
  });

  return { onadd, onretry };
};

afterEach(() => {
  cleanup();
});

describe("the join landing", () => {
  it("offers Add to Slack as a button and the Reintersect path as a link", async () => {
    const { onadd } = renderLanding();

    await fireEvent.click(screen.getByRole("button", { name: m.connect_join_add_to_slack() }));

    expect(onadd).toHaveBeenCalledExactlyOnceWith("slack");
    expect(
      screen.getByRole("link", { name: m.connect_join_add_to_reintersect() }).getAttribute("href"),
    ).toBe(REINTERSECT_HREF);
  });

  it("leads with Add to Reintersect as the one violet action", () => {
    renderLanding({ invite: STORY_DISCORD_INVITE });

    expect(actions().map(({ testId }) => testId)).toEqual([
      "connect-join-use-reintersect",
      "connect-join-add-to-slack",
      "connect-join-add-to-discord",
    ]);
    expect(signalled()).toEqual(["connect-join-use-reintersect"]);
  });

  it("offers only Slack when the invite allows no Reintersect path", () => {
    renderLanding({ invite: STORY_SLACK_ONLY_INVITE });

    expect(screen.getByRole("button", { name: m.connect_join_add_to_slack() })).not.toBeNull();
    expect(screen.queryByRole("link", { name: m.connect_join_add_to_reintersect() })).toBeNull();
    expect(signalled()).toEqual(["connect-join-add-to-slack"]);
  });

  it("makes a lone Discord path the violet action", () => {
    renderLanding({ invite: STORY_DISCORD_ONLY_INVITE });

    expect(signalled()).toEqual(["connect-join-add-to-discord"]);
  });

  it("leaves both chat paths neutral when the invite offers no Reintersect path", () => {
    renderLanding({ invite: STORY_CHAT_ONLY_INVITE });

    expect(actions().map(({ testId }) => testId)).toEqual([
      "connect-join-add-to-slack",
      "connect-join-add-to-discord",
    ]);
    expect(signalled()).toEqual([]);
  });

  it("offers Add to Discord only when the invite allows it", async () => {
    const { onadd } = renderLanding({ invite: STORY_DISCORD_INVITE });

    await fireEvent.click(screen.getByRole("button", { name: m.connect_discord_join_add() }));

    expect(onadd).toHaveBeenCalledExactlyOnceWith("discord");
    expect(screen.getByText(m.connect_discord_join_column_title())).not.toBeNull();
    expect(screen.getByText(m.connect_discord_join_two_factor())).not.toBeNull();

    cleanup();
    renderLanding();

    expect(screen.queryByRole("button", { name: m.connect_discord_join_add() })).toBeNull();
    expect(screen.queryByText(m.connect_discord_join_column_title())).toBeNull();
  });

  it("holds both chat buttons while Discord opens", () => {
    renderLanding({ invite: STORY_DISCORD_INVITE, pending: "discord" });

    expect(
      screen
        .getByRole("button", { name: m.connect_discord_join_opening() })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: m.connect_join_add_to_slack() }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("holds the Slack button while Slack opens", () => {
    renderLanding({ pending: "slack" });

    const button = screen.getByRole("button", { name: m.connect_join_opening_slack() });

    expect(button.hasAttribute("disabled")).toBe(true);
  });

  it("retries a failed load", async () => {
    const { onretry } = renderLanding({ invite: undefined, loadFailed: true });

    await fireEvent.click(screen.getByRole("button", { name: m.common_actions_try_again() }));

    expect(onretry).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("connect-join-page")).toBeNull();
  });
});
