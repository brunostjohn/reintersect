import { STORY_BACKEND_URL } from "@reintersect/connect-svelte/fixtures";
import { m } from "@reintersect/copy/messages";
import { composeStories, type composeStory } from "@storybook/sveltekit";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as chatMarkdown from "$lib/publicLinks/chat/ChatMarkdown.stories.svelte";
import * as publicChatView from "$lib/publicLinks/chat/PublicChatView.stories.svelte";
import * as publicLinkEmbedCard from "$lib/publicLinks/embed/PublicLinkEmbedCard.stories.svelte";
import * as publicLinkEmbedState from "$lib/publicLinks/embed/PublicLinkEmbedState.stories.svelte";
import * as publicLinkMasthead from "$lib/publicLinks/PublicLinkMasthead.stories.svelte";
import * as publicLinkPage from "$lib/publicLinks/PublicLinkPage.stories.svelte";
import * as publicLinkStateView from "$lib/publicLinks/PublicLinkStateView.stories.svelte";
import * as recapStates from "$lib/RecapStateView.stories.svelte";
import * as rsvpInvite from "$lib/RsvpInvite.stories.svelte";
import { memberPillDismissalKey } from "$lib/workspaceBanner/memberPillDismissal";
import * as memberBanner from "$lib/workspaceBanner/WorkspaceBanner.stories.svelte";

const { beaconSent } = vi.hoisted(() => ({ beaconSent: vi.fn() }));

vi.mock("$lib/recapOpen", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/recapOpen")>()),
  postBeacon: beaconSent,
}));

vi.mock("$app/state", () => ({
  page: {
    url: new URL(
      "https://shared.reintersect.com/call/Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA?segment=12",
    ),
    params: {},
    state: {},
  },
}));

const { networkRequest, streamOpened } = vi.hoisted(() => {
  const request = vi.fn((input: RequestInfo | URL) =>
    Promise.reject(new Error(`Unexpected story network request to ${String(input)}`)),
  );
  const stream = vi.fn();

  vi.stubGlobal("fetch", request);
  vi.stubGlobal(
    "EventSource",
    class {
      constructor(url: string | URL) {
        stream(url);
      }

      addEventListener() {}

      removeEventListener() {}

      close() {}
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}

      unobserve() {}

      disconnect() {}
    },
  );
  Element.prototype.scrollTo = () => undefined;

  return { networkRequest: request, streamOpened: stream };
});

const MEMBER_TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

const modules = {
  recapStates,
  rsvpInvite,
  memberBanner,
  publicLinkPage,
  publicLinkStateView,
  publicLinkMasthead,
  publicChatView,
  chatMarkdown,
  publicLinkEmbedCard,
  publicLinkEmbedState,
} as unknown as Record<string, Parameters<typeof composeStories>[0]>;

const composed = Object.fromEntries(
  Object.entries(modules).map(([name, stories]) => [name, composeStories(stories)]),
) as Record<string, Record<string, ReturnType<typeof composeStory>>>;
const cases = Object.entries(composed).flatMap(([group, stories]) =>
  Object.entries(stories).map(([name, story]) => ({ name: `${group}/${name}`, story })),
);

const renderStory = async (story: ReturnType<typeof composeStory>) => {
  const view = render(story.Component, { props: story.props });

  await tick();

  return view;
};

afterEach(() => {
  cleanup();
  expect(networkRequest).not.toHaveBeenCalled();
  expect(streamOpened).not.toHaveBeenCalled();
});

describe("portable share app stories", () => {
  it("extracts at least one story from every module", () => {
    for (const stories of Object.values(composed)) {
      expect(Object.keys(stories).length).toBeGreaterThan(0);
    }
  });

  it.each(cases)("renders $name", async ({ story }) => {
    await renderStory(story);
  });

  it("sends a public link's open beacon from its page", async () => {
    await renderStory(composed.publicLinkPage.LongPost);

    expect(beaconSent).toHaveBeenCalledWith(
      `${STORY_BACKEND_URL}/public-links/${MEMBER_TOKEN}/open`,
    );
  });

  it("renders no banner while the membership check is pending or for a guest", async () => {
    await renderStory(composed.memberBanner.LoadingRendersNothing);
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();

    await renderStory(composed.memberBanner.GuestRendersNothing);
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();

    await renderStory(composed.memberBanner.DismissedRendersNothing);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("hides the pill for this link for the rest of the session once dismissed", async () => {
    try {
      await renderStory(composed.memberBanner.Member);
      await fireEvent.click(
        screen.getByRole("button", { name: m.calls_recap_share_member_dismiss() }),
      );
      cleanup();

      await renderStory(composed.memberBanner.Member);
      expect(screen.queryByRole("link")).toBeNull();
    } finally {
      sessionStorage.removeItem(memberPillDismissalKey({ surface: "recap", token: MEMBER_TOKEN }));
    }
  });

  it("carries the page's segment onto a member's recap link", async () => {
    await renderStory(composed.memberBanner.Member);

    const link = screen.getByRole("link", { name: new RegExp(m.calls_recap_share_member_note()) });

    expect(new URL(link.getAttribute("href") ?? "").searchParams.get("segment")).toBe("12");
  });

  it("names the other workspace a member's call lives in", async () => {
    await renderStory(composed.memberBanner.MemberInAnotherWorkspace);

    expect(
      screen.getByText(m.calls_recap_share_member_workspace({ workspace: "Northwind" })),
    ).not.toBeNull();
  });

  it("offers the invite note on the invite page", async () => {
    await renderStory(composed.memberBanner.InviteMember);

    const link = screen.getByRole("link", { name: new RegExp(m.calls_rsvp_member_note()) });

    expect(link.textContent).toContain(m.calls_rsvp_member_answer_in_app());
  });

  it("shows each recap state's own title", async () => {
    const titles = [
      [composed.recapStates.Missing, m.calls_recap_share_missing_title()],
      [composed.recapStates.StillBeingWritten, m.calls_recap_share_not_ready_title()],
      [composed.recapStates.Failed, m.calls_recap_share_failed_title()],
      [composed.recapStates.WriteFailed, m.calls_recap_share_write_failed_title()],
      [composed.recapStates.Skipped, m.calls_recap_share_skipped_title()],
      [composed.recapStates.Unexpected, m.calls_recap_share_unexpected_title()],
    ] as const;

    for (const [story, title] of titles) {
      await renderStory(story);
      expect(screen.getByRole("heading", { level: 1 }).textContent?.trim()).toBe(title);
      cleanup();
    }
  });

  it("offers Try again once the recap's live updates are lost", async () => {
    await renderStory(composed.recapStates.StillBeingWrittenConnectionLost);

    expect(screen.getByText(m.calls_recap_share_events_lost())).not.toBeNull();
    expect(screen.getByRole("link", { name: m.common_actions_try_again() })).not.toBeNull();
  });

  it("answers an invite from the choices and hides the calendar after Can't", async () => {
    await renderStory(composed.rsvpInvite.Open);

    expect(screen.getByText(m.calls_rsvp_calendar_add())).not.toBeNull();

    await fireEvent.click(screen.getByRole("button", { name: m.calls_recap_rsvp_declined() }));

    expect(screen.getByText(m.calls_rsvp_recorded_declined())).not.toBeNull();
    expect(screen.queryByText(m.calls_rsvp_calendar_add())).toBeNull();
  });
});
