import { CIRCLE_MEMBERS_PAGE_SIZE, getCircleMembersPageQuery, queries } from "@reintersect/zero";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import {
  INTENT_PREFETCH_TTL,
  PREFETCH_INTENT_REST_MS,
} from "$lib/prefetches/usePrefetchIntent.svelte";
import { addMembersDialogState } from "./addMembersDialogState.svelte";
import InviteTrigger from "./InviteTrigger.svelte";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  addMembersDialogState.open = false;
  addMembersDialogState.slug = null;
});

test.each([
  { begin: "pointermove", end: "pointerleave", pointerType: "mouse" },
  { begin: "focusin", end: "focusout", pointerType: "" },
  { begin: "pointerdown", end: "pointercancel", pointerType: "touch" },
])("warms the circle's members only during $begin intent", async ({ begin, end, pointerType }) => {
  const release = vi.fn();
  const preload = vi.fn(() => ({ complete: Promise.resolve(), cleanup: release }));
  render(InviteTrigger, {
    props: { slug: "design" },
    context: new Map([[ZERO_CONTEXT_KEY, { current: { preload } }]]),
  });
  const button = screen.getByRole("button", { name: "Add members" });
  expect(preload).not.toHaveBeenCalled();

  const event = new Event(begin, { bubbles: true });
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    isPrimary: { value: true },
    button: { value: 0 },
    movementX: { value: 3 },
    movementY: { value: 0 },
  });
  await fireEvent(button, event);
  vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
  await tick();

  expect(preload).toHaveBeenCalledTimes(2);
  expect(preload).toHaveBeenCalledWith(queries.circles.findBySlug({ teamSlug: "design" }), {
    ttl: INTENT_PREFETCH_TTL,
  });
  expect(preload).toHaveBeenCalledWith(
    getCircleMembersPageQuery({
      circleSlug: "design",
      dir: "backward",
      limit: CIRCLE_MEMBERS_PAGE_SIZE,
      start: null,
    }),
    { ttl: INTENT_PREFETCH_TTL },
  );

  const releaseEvent = new Event(end, { bubbles: true });
  Object.defineProperties(releaseEvent, {
    pointerType: { value: pointerType },
    isPrimary: { value: true },
  });
  await fireEvent(button, releaseEvent);
  expect(release).toHaveBeenCalledTimes(2);

  await fireEvent.click(button);
  expect(addMembersDialogState.open).toBe(true);
  expect(addMembersDialogState.slug).toBe("design");
});
