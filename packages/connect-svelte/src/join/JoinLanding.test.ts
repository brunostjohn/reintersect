import type { ComponentProps } from "svelte";
import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import JoinLandingHost from "./JoinLandingHost.test.svelte";
import { STORY_NORTHWIND_INVITE, STORY_SLACK_ONLY_INVITE } from "./joinStoryFixtures";

const REINTERSECT_HREF = "https://app.reintersect.test/connect/join/invite_token-1/reintersect";

const renderLanding = (props: Partial<ComponentProps<typeof JoinLandingHost>> = {}) => {
  const onaddtoslack = vi.fn();
  const onretry = vi.fn();

  render(JoinLandingHost, {
    props: {
      invite: STORY_NORTHWIND_INVITE,
      reintersectHref: REINTERSECT_HREF,
      onaddtoslack,
      onretry,
      ...props,
    },
  });

  return { onaddtoslack, onretry };
};

afterEach(() => {
  cleanup();
});

describe("the join landing", () => {
  it("offers Add to Slack as a button and the Reintersect path as a link", async () => {
    const { onaddtoslack } = renderLanding();

    await fireEvent.click(screen.getByRole("button", { name: m.connect_join_add_to_slack() }));

    expect(onaddtoslack).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("link", { name: m.connect_join_use_reintersect() }).getAttribute("href"),
    ).toBe(REINTERSECT_HREF);
  });

  it("offers only Slack when the invite allows no Reintersect path", () => {
    renderLanding({ invite: STORY_SLACK_ONLY_INVITE });

    expect(screen.getByRole("button", { name: m.connect_join_add_to_slack() })).not.toBeNull();
    expect(screen.queryByRole("link", { name: m.connect_join_use_reintersect() })).toBeNull();
  });

  it("holds the Slack button while Slack opens", () => {
    renderLanding({ slackPending: true });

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
