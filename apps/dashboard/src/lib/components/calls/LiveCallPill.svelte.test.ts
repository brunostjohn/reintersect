import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, expect, it } from "vitest";
import { CALL_FIXTURE_NOW, callFixture } from "$lib/components/calls/block/callFixtures";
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
  expect(screen.queryByText(/calls?$/)).toBeNull();
});

it("counts an ended call without a live pill", () => {
  render(LiveCallPillPlayground, { calls: [endedCall("call-ended")] });

  expect(screen.getByText("1 call")).toBeTruthy();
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

  expect(screen.getByText("Live call · 2")).toBeTruthy();
  expect(screen.getByText("3 calls")).toBeTruthy();
});
