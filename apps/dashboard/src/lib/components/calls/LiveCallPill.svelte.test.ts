import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it } from "vitest";
import { CALL_FIXTURE_NOW, callFixture } from "$lib/components/calls/block/callFixtures";
import { callMirrorFixture, mirrorStateFixtures } from "$lib/components/calls/block/mirrorFixtures";
import CallsCountChip from "./CallsCountChip.svelte";
import LiveCallPill from "./LiveCallPill.svelte";
import LiveCallPillPlayground from "./LiveCallPillPlayground.svelte";

const HOUR = 3_600_000;

const endedCall = (id: string) =>
  callFixture({
    id,
    status: "ended",
    presentCount: 0,
    endedAt: CALL_FIXTURE_NOW - HOUR,
    processingStatus: "ready",
  });

afterEach(() => {
  cleanup();
});

it("renders nothing outside a circle calls provider", () => {
  const pill = render(LiveCallPill, { postId: "post-1" });
  const chip = render(CallsCountChip, { postId: "post-1" });

  expect(pill.container.textContent?.trim()).toBe("");
  expect(chip.container.textContent?.trim()).toBe("");
});

it("shows neither badge when the conversation has no calls", () => {
  render(LiveCallPillPlayground, { calls: [] });

  expect(screen.queryByText(/Live call/)).toBeNull();
  expect(screen.queryByText(/meetings?$/)).toBeNull();
});

it("counts an ended call without a live pill", () => {
  render(LiveCallPillPlayground, { calls: [endedCall("call-ended")] });

  expect(screen.getByText("1 meeting")).toBeTruthy();
  expect(screen.queryByText(/Live call/)).toBeNull();
});

it("shows the live pill beside the count of visible calls", () => {
  render(LiveCallPillPlayground, {
    calls: [
      callFixture({ presentCount: 2 }),
      endedCall("call-ended-1"),
      endedCall("call-ended-2"),
      callFixture({ id: "call-cancelled", status: "cancelled" }),
      callFixture({
        id: "call-unjoined",
        status: "scheduled",
        scheduledFor: null,
        startedAt: null,
      }),
      callFixture({ id: "call-elsewhere", postId: "post-2", status: "ended" }),
    ],
  });

  expect(screen.getByText("Live meeting · 2")).toBeTruthy();
  expect(screen.getByText("3 meetings")).toBeTruthy();
});

it("shows the live pill while a call hosted by a connected workspace is live", () => {
  render(LiveCallPillPlayground, { mirrors: [callMirrorFixture({ presentCount: 2 })] });

  expect(screen.getByText("Live meeting · 2")).toBeTruthy();
  expect(screen.getByText("1 meeting")).toBeTruthy();
});

it("prefers the conversation's own live call over a hosted one", () => {
  render(LiveCallPillPlayground, {
    calls: [callFixture({ presentCount: 4 })],
    mirrors: [callMirrorFixture({ presentCount: 2 })],
  });

  expect(screen.getByText("Live meeting · 4")).toBeTruthy();
  expect(screen.getByText("2 meetings")).toBeTruthy();
});

it("hides the pill once nobody is left in the hosted call", () => {
  render(LiveCallPillPlayground, { mirrors: [callMirrorFixture({ presentCount: 0 })] });

  expect(screen.queryByText(/Live call/)).toBeNull();
  expect(screen.getByText("1 meeting")).toBeTruthy();
});

it("ignores hosted calls in a circle without a Reintersect connection", () => {
  render(LiveCallPillPlayground, {
    mirrors: [callMirrorFixture({ presentCount: 2 })],
    connection: "none",
  });

  expect(screen.queryByText(/Live call/)).toBeNull();
  expect(screen.queryByText(/meetings?$/)).toBeNull();
});

it("shows neither badge while the calls load or fail", () => {
  const calls = [callFixture({ presentCount: 2 })];
  const mirrors = [callMirrorFixture({ presentCount: 2 })];

  render(LiveCallPillPlayground, { calls, mirrors, state: "loading" });
  render(LiveCallPillPlayground, { calls, mirrors, state: "error" });

  expect(screen.queryByText(/Live call/)).toBeNull();
  expect(screen.queryByText(/meetings?$/)).toBeNull();
});

it("reads only the circle's live calls once and each listed conversation's own calls", () => {
  const materialized: (string | undefined)[] = [];

  render(LiveCallPillPlayground, {
    mirrors: [callMirrorFixture({ presentCount: 2 })],
    postIds: ["post-1", "post-2", "post-3"],
    onMaterialize: (queryName) => materialized.push(queryName),
  });

  const count = (name: string) => materialized.filter((queryName) => queryName === name).length;

  expect(count("calls.liveForTeam")).toBe(1);
  expect(count("calls.liveMirrorsForTeam")).toBe(1);
  expect(count("calls.statesForPost")).toBe(3);
  expect(count("calls.mirrorsForPost")).toBe(3);
  expect(materialized).not.toContain("calls.forTeam");
  expect(materialized).not.toContain("calls.mirrorsForTeam");
  expect(screen.getAllByText("Live meeting · 2")).toHaveLength(1);
});

it("counts a hosted call only on its own conversation", () => {
  render(LiveCallPillPlayground, {
    mirrors: [
      callMirrorFixture({ ...mirrorStateFixtures(Date.now()).ended_summary, postId: "post-2" }),
    ],
    postIds: ["post-1", "post-2"],
  });

  expect(screen.getAllByText("1 meeting")).toHaveLength(1);
});
