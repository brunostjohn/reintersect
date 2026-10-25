import type { ComponentProps } from "svelte";
import type CallCard from "./CallCard.svelte";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveCallCardState } from "$lib/components/calls/callCardState";
import CallCardTestHost from "./CallCardTestHost.svelte";
import {
  CALL_FIXTURE_NOW,
  CALL_SUMMARY_FIXTURE,
  callFixture,
  callParticipantFixture,
} from "./callFixtures";

type CardProps = ComponentProps<typeof CallCard>;

const MINUTE = 60_000;

const READ_ONLY = { onJoin: undefined, onCopyLink: undefined };

const renderCard = (call: CardProps["call"], overrides: Partial<CardProps> = {}) => {
  const cardState = deriveCallCardState(call, CALL_FIXTURE_NOW);

  if (cardState === "hidden") throw new Error("hidden fixture");

  const handlers = {
    onJoin: vi.fn(),
    onCopyLink: vi.fn(),
    onCancel: vi.fn(),
  };

  render(CallCardTestHost, {
    call,
    cardState,
    nowMs: CALL_FIXTURE_NOW,
    ...handlers,
    ...overrides,
  });

  return handlers;
};

const openMenu = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "Call actions" }));
};

beforeEach(() => {
  vi.useFakeTimers({ now: CALL_FIXTURE_NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("CallCard", () => {
  it("offers Join on a live call and reports who is in it", async () => {
    const { onJoin } = renderCard(callFixture());

    expect(screen.getByText(/Live ·/)).toBeTruthy();
    expect(screen.getByText("24:12")).toBeTruthy();
    expect(screen.getByText("3 in the meeting")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(onJoin).toHaveBeenCalledOnce();
  });

  it("says what the room is on when the topic is fresh", () => {
    renderCard(
      callFixture({
        liveHeadline: "on the pricing page now",
        liveHeadlineAt: CALL_FIXTURE_NOW - 2 * MINUTE,
      }),
    );

    expect(screen.getByText("· on the pricing page now")).toBeTruthy();
  });

  it("drops a topic older than five minutes", () => {
    renderCard(
      callFixture({
        liveHeadline: "on the pricing page now",
        liveHeadlineAt: CALL_FIXTURE_NOW - 6 * MINUTE,
      }),
    );

    expect(screen.queryByText(/on the pricing page now/)).toBeNull();
    expect(screen.getByText("24:12")).toBeTruthy();
  });

  it("keeps the topic off a live call nobody is in", () => {
    renderCard(
      callFixture({
        presentCount: 0,
        liveHeadline: "on the pricing page now",
        liveHeadlineAt: CALL_FIXTURE_NOW,
      }),
    );

    expect(screen.queryByText(/on the pricing page now/)).toBeNull();
  });

  it("offers Join once everyone has left", () => {
    renderCard(callFixture({ presentCount: 0 }));

    expect(screen.getByText("Nobody's in the meeting right now")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join" })).toBeTruthy();
  });

  it("hides Join until a scheduled call's window opens", () => {
    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 2 * 60 * MINUTE,
        durationMinutes: 30,
      }),
    );

    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
  });

  it("offers Join inside the fifteen-minute window", () => {
    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 12 * MINUTE,
      }),
    );

    expect(screen.getByText("Starts in 12 min")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join" })).toBeTruthy();
  });

  it.each([
    { canCancel: true, visible: true },
    { canCancel: false, visible: false },
  ])("shows Cancel the call only when allowed ($canCancel)", async ({ canCancel, visible }) => {
    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 2 * 60 * MINUTE,
      }),
      { canCancel },
    );

    await openMenu();

    expect(Boolean(await screen.findByText("Copy join link"))).toBe(true);
    expect(screen.queryByText("Cancel the call") !== null).toBe(visible);
  });

  it.each([
    { processingStatus: "transcribing", line: "Transcribing…" },
    { processingStatus: "summarizing", line: "Writing the summary…" },
  ] as const)("shimmers only while working: $processingStatus", ({ processingStatus, line }) => {
    renderCard(
      callFixture({ status: "ended", presentCount: 0, durationSeconds: 1452, processingStatus }),
    );

    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByText("24 min · 3 people")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
  });

  it("previews a ready summary and links to the summary page", () => {
    renderCard(
      callFixture({
        status: "ended",
        presentCount: 0,
        durationSeconds: 1452,
        processingStatus: "ready",
        summary: CALL_SUMMARY_FIXTURE,
      }),
      {
        summaryHref: "/call/summary?source=card",
        transcriptHref: "/call/summary?source=card&tab=transcript",
      },
    );

    expect(screen.queryByText("Transcribing…")).toBeNull();
    expect(screen.getByText(CALL_SUMMARY_FIXTURE.headline)).toBeTruthy();
    expect(screen.getByText(CALL_SUMMARY_FIXTURE.overview.text)).toBeTruthy();
    expect(screen.getByText("1 agreed · 2 next steps · 1 open question")).toBeTruthy();
    expect(screen.queryByText("Ada Lovelace:")).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the summary" })).toBeNull();
    expect(screen.getByRole("link", { name: "Call" }).getAttribute("href")).toBe(
      "/call/summary?source=card",
    );
    expect(screen.getByRole("link", { name: "Transcript" }).getAttribute("href")).toBe(
      "/call/summary?source=card&tab=transcript",
    );
  });

  it("opens the call from anywhere on a live card but not from its controls", async () => {
    const onOpen = vi.fn();
    const { onJoin } = renderCard(callFixture({ title: "Pricing review" }), {
      callHref: "/call/call-1",
      onOpen,
      onRename: vi.fn(),
    });
    const link = screen.getByRole("link", { name: "Pricing review" });

    expect(link.getAttribute("href")).toBe("/call/call-1");

    await fireEvent.click(screen.getByRole("button", { name: "Join" }));
    await openMenu();

    expect(onJoin).toHaveBeenCalledOnce();
    expect(onOpen).not.toHaveBeenCalled();

    await fireEvent.click(link);

    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("leaves modified clicks on the card link to the browser", async () => {
    const onOpen = vi.fn();

    renderCard(callFixture(), { callHref: "/call/call-1", onOpen });

    const preventedBeforeBrowser = vi.fn();
    const stopNavigation = (event: MouseEvent) => {
      preventedBeforeBrowser(event.defaultPrevented);
      event.preventDefault();
    };

    document.addEventListener("click", stopNavigation);
    await fireEvent.click(screen.getByRole("link", { name: "Call" }), { metaKey: true });
    document.removeEventListener("click", stopNavigation);

    expect(onOpen).not.toHaveBeenCalled();
    expect(preventedBeforeBrowser).toHaveBeenCalledWith(false);
  });

  it("links an ended call's card to its summary", () => {
    const onOpen = vi.fn();

    renderCard(
      callFixture({
        status: "ended",
        presentCount: 0,
        durationSeconds: 600,
        processingStatus: "failed",
      }),
      { callHref: "/call/call-1", summaryHref: "/call/summary?source=card", onOpen },
    );

    expect(screen.getByRole("link", { name: "Call" }).getAttribute("href")).toBe(
      "/call/summary?source=card",
    );
  });

  it("leads with the call's own title", () => {
    renderCard(callFixture({ title: "Pricing review" }));

    expect(screen.getByText("Pricing review")).toBeTruthy();
  });

  it("groups answers and lets an invited viewer answer", async () => {
    const participants = [
      callParticipantFixture({ firstName: "Ada", invitedAt: 1, firstJoinedAt: null }),
      callParticipantFixture({
        firstName: "Sam",
        invitedAt: 1,
        firstJoinedAt: null,
        rsvp: "going",
      }),
    ];
    const onRsvp = vi.fn();

    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 2 * 60 * MINUTE,
        participants,
        invites: [
          { id: "invite-1", email: "guest@example.com", cancelledAt: null, rsvp: "maybe" },
        ] as unknown as CardProps["call"]["invites"],
      }),
      { viewerMemberId: "member-ada", onRsvp },
    );

    expect(screen.getByText("Going 1")).toBeTruthy();
    expect(screen.getByText("Maybe 1")).toBeTruthy();
    expect(screen.getByText("No answer 1")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Going" }).getAttribute("aria-pressed")).toBe(
      "false",
    );

    await fireEvent.click(screen.getByRole("button", { name: "Can't" }));

    expect(onRsvp).toHaveBeenCalledWith("declined");
  });

  it("names who answered on each group without leaving the card", async () => {
    const onOpen = vi.fn();

    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 2 * 60 * MINUTE,
        participants: [
          callParticipantFixture({
            firstName: "Sam",
            invitedAt: 1,
            firstJoinedAt: null,
            rsvp: "going",
          }),
          callParticipantFixture({
            firstName: "Noor",
            invitedAt: 1,
            firstJoinedAt: null,
            rsvp: "going",
          }),
        ],
      }),
      { callHref: "/call/call-1", onOpen },
    );

    const going = screen.getByRole("button", { name: /Going 2/ });

    expect(going.textContent).toContain("Sam Lovelace, Noor Lovelace");

    await fireEvent.click(going);

    expect(onOpen).not.toHaveBeenCalled();
  });

  it("hides the answer choices from a viewer who was not invited", () => {
    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 2 * 60 * MINUTE,
        participants: [
          callParticipantFixture({ firstName: "Sam", invitedAt: 1, firstJoinedAt: null }),
        ],
      }),
      { viewerMemberId: "member-ada", onRsvp: vi.fn() },
    );

    expect(screen.getByText("No answer 1")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Your answer" })).toBeNull();
  });

  it("offers Name this call when renaming is allowed", async () => {
    const onRename = vi.fn();

    renderCard(callFixture(), { onRename });
    await openMenu();
    await fireEvent.click(await screen.findByText("Name this call…"));

    expect(onRename).toHaveBeenCalledOnce();
  });

  it("offers Move the call on an upcoming call only", async () => {
    const onMove = vi.fn();

    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 2 * 60 * MINUTE,
      }),
      { onMove },
    );
    await openMenu();
    await fireEvent.click(await screen.findByText("Move the call…"));

    expect(onMove).toHaveBeenCalledOnce();

    cleanup();

    renderCard(callFixture(), { onMove, onRename: vi.fn() });
    await openMenu();

    expect(await screen.findByText("Name this call…")).toBeTruthy();
    expect(screen.queryByText("Move the call…")).toBeNull();
  });

  it("marks a deleted recap with who deleted it and drops the summary link", () => {
    renderCard(
      callFixture({
        status: "ended",
        presentCount: 0,
        durationSeconds: 1452,
        processingStatus: "ready",
        summary: CALL_SUMMARY_FIXTURE,
        recapDeletedAt: CALL_FIXTURE_NOW,
        recapDeletedById: "member-ada",
      }),
      { summaryHref: "/summary" },
    );

    expect(screen.getByText("Recap deleted by Ada")).toBeTruthy();
    expect(screen.getByText("24 min · 3 people")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("names a deleter who was not on the call from the looked-up name", () => {
    renderCard(
      callFixture({
        status: "ended",
        presentCount: 0,
        durationSeconds: 1452,
        processingStatus: "ready",
        recapDeletedAt: CALL_FIXTURE_NOW,
        recapDeletedById: "member-admin",
      }),
      { recapDeleterName: "Priya" },
    );

    expect(screen.getByText("Recap deleted by Priya")).toBeTruthy();
  });

  it("offers Try again on a failed summary only when a retry is wired", () => {
    const failed = callFixture({
      status: "ended",
      presentCount: 0,
      durationSeconds: 600,
      processingStatus: "failed",
    });

    renderCard(failed);
    expect(screen.getByText("Couldn't write the summary.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

    cleanup();

    const onRetry = vi.fn();
    renderCard(failed, { onRetry });
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("shows a live call without Join but keeps End for everyone without write actions", async () => {
    const onEnd = vi.fn();

    renderCard(callFixture({ title: "Pricing review" }), { ...READ_ONLY, onEnd });

    expect(screen.getByText(/Live ·/)).toBeTruthy();
    expect(screen.getByText("Pricing review")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Pricing review" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();

    await openMenu();
    await fireEvent.click(await screen.findByText("End for everyone"));

    expect(screen.queryByText("Copy join link")).toBeNull();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("keeps a scheduled call's answers and Cancel but drops Copy link and the choices without write actions", async () => {
    renderCard(
      callFixture({
        status: "scheduled",
        startedAt: null,
        presentCount: 0,
        scheduledFor: CALL_FIXTURE_NOW + 12 * MINUTE,
        participants: [
          callParticipantFixture({ firstName: "Ada", invitedAt: 1, firstJoinedAt: null }),
          callParticipantFixture({
            firstName: "Sam",
            invitedAt: 1,
            firstJoinedAt: null,
            rsvp: "going",
          }),
        ],
      }),
      { ...READ_ONLY, viewerMemberId: "member-ada", canCancel: true },
    );

    expect(screen.getByText("Starts in 12 min")).toBeTruthy();
    expect(screen.getByText("Going 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Your answer" })).toBeNull();

    await openMenu();

    expect(await screen.findByText("Cancel the call")).toBeTruthy();
    expect(screen.queryByText("Copy join link")).toBeNull();
  });

  it("keeps the summary and transcript links on an ended call without write actions", async () => {
    renderCard(
      callFixture({
        status: "ended",
        presentCount: 0,
        durationSeconds: 1452,
        processingStatus: "ready",
        summary: CALL_SUMMARY_FIXTURE,
      }),
      {
        ...READ_ONLY,
        summaryHref: "/call/summary?source=card",
        transcriptHref: "/call/summary?source=card&tab=transcript",
      },
    );

    expect(screen.getByRole("link", { name: "Call" }).getAttribute("href")).toBe(
      "/call/summary?source=card",
    );
    expect(screen.getByRole("link", { name: "Transcript" })).toBeTruthy();

    await openMenu();

    expect(await screen.findByText("View transcript")).toBeTruthy();
    expect(screen.queryByText("Name this call…")).toBeNull();
  });
});
