import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it } from "vitest";
import { CALL_FIXTURE_NOW, callFixture } from "$lib/components/calls/block/callFixtures";
import { callMirrorFixture, mirrorStateFixtures } from "$lib/components/calls/block/mirrorFixtures";
import LiveCallPillPlayground from "./LiveCallPillPlayground.svelte";

const HOUR = 3_600_000;

afterEach(() => {
  cleanup();
});

it("counts the conversation's own calls and the calls hosted elsewhere together", () => {
  const hosted = mirrorStateFixtures(Date.now());

  render(LiveCallPillPlayground, {
    calls: [
      callFixture({
        id: "call-ended",
        status: "ended",
        presentCount: 0,
        endedAt: CALL_FIXTURE_NOW - HOUR,
        processingStatus: "ready",
      }),
    ],
    mirrors: [hosted.ended_summary, hosted.scheduled, hosted.live],
  });

  expect(screen.getByText("4 meetings")).toBeTruthy();
});

it("leaves out a hosted call that never started", () => {
  render(LiveCallPillPlayground, {
    mirrors: [
      callMirrorFixture({
        status: "scheduled",
        scheduledFor: null,
        startedAt: null,
        presentCount: 0,
      }),
    ],
  });

  expect(screen.queryByText(/meetings?$/)).toBeNull();
});

it("counts hosted calls only in a circle with a Reintersect connection", () => {
  render(LiveCallPillPlayground, {
    calls: [callFixture({ id: "call-ended", status: "ended", presentCount: 0 })],
    mirrors: [callMirrorFixture({ status: "ended", presentCount: 0 })],
    connection: "none",
  });

  expect(screen.getByText("1 meeting")).toBeTruthy();
});
