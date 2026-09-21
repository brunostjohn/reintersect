import { queries } from "@reintersect/zero";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import { addMembersDialogState } from "./addMembersDialogState.svelte";
import InviteTrigger from "./InviteTrigger.svelte";

afterEach(() => {
  cleanup();
  addMembersDialogState.open = false;
  addMembersDialogState.slug = null;
});

test.each([
  { begin: "pointerenter", end: "pointerleave", pointerType: "mouse" },
  { begin: "focusin", end: "focusout", pointerType: "" },
  { begin: "pointerdown", end: "pointercancel", pointerType: "touch" },
])("warms members only during $begin intent", async ({ begin, end, pointerType }) => {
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
  });
  await fireEvent(button, event);

  expect(preload).toHaveBeenCalledExactlyOnceWith(queries.orgs.orgMembers({ search: undefined }), {
    ttl: "1m",
  });

  const releaseEvent = new Event(end, { bubbles: true });
  Object.defineProperties(releaseEvent, {
    pointerType: { value: pointerType },
    isPrimary: { value: true },
  });
  await fireEvent(button, releaseEvent);
  expect(release).toHaveBeenCalledOnce();

  await fireEvent.click(button);
  expect(addMembersDialogState.open).toBe(true);
  expect(addMembersDialogState.slug).toBe("design");
});
