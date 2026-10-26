import type { ActivityEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ActivityRowMenuHarness from "./ActivityRowMenuHarness.test.svelte";

const ENTRY: ActivityEntry = {
  id: "item-rate-limits",
  subjectKind: "conversation",
  subjectId: "post-rate-limits",
  reason: "waitingOnYou",
  actor: null,
  agentKind: null,
  circle: null,
  postId: "post-rate-limits",
  refiledPostId: null,
  phase: null,
  title: "Public API rate limits",
  titleByMachine: false,
  verb: "reply",
  target: null,
  unread: true,
  needsYou: true,
  requestVerbs: [],
  streamKey: null,
  summary: null,
  unavailable: false,
  deleted: false,
  snoozed: false,
  lastEventAt: 1000,
};

const actionsSpy = () => ({
  onmarkread: vi.fn(),
  onmarkunread: vi.fn(),
  onsnooze: vi.fn(),
  ondelete: vi.fn(),
});

const menuItem = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (item) => item.textContent?.trim() === label,
  );

afterEach(() => {
  document.body.replaceChildren();
});

const rightClick = async (entry: ActivityEntry) => {
  const actions = actionsSpy();
  const onselect = vi.fn();
  const harness = mount(ActivityRowMenuHarness, {
    props: { entry, actions, onselect },
    target: document.body,
  });

  flushSync();

  const row = document.querySelector<HTMLElement>("[data-activity-row]");

  row?.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }),
  );
  await tick();
  await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());

  return { actions, onselect, harness };
};

describe("ActivityRowMenu", () => {
  it("opens on right-click without selecting the row or marking it read", async () => {
    const { actions, onselect, harness } = await rightClick(ENTRY);

    expect(onselect).not.toHaveBeenCalled();
    expect(actions.onmarkread).not.toHaveBeenCalled();
    expect(menuItem(m.activity_mark_read())).toBeDefined();
    expect(menuItem(m.activity_mark_unread())).toBeUndefined();

    await unmount(harness);
  });

  it("marks the right-clicked row read only when asked", async () => {
    const { actions, harness } = await rightClick(ENTRY);

    menuItem(m.activity_mark_read())?.click();

    await vi.waitFor(() => expect(actions.onmarkread).toHaveBeenCalledWith(ENTRY));
    expect(actions.ondelete).not.toHaveBeenCalled();

    await unmount(harness);
  });

  it("opens from Shift+F10 on the focused row", async () => {
    const actions = actionsSpy();
    const onselect = vi.fn();
    const harness = mount(ActivityRowMenuHarness, {
      props: { entry: ENTRY, actions, onselect },
      target: document.body,
    });

    flushSync();
    document.querySelector<HTMLElement>("[data-activity-row]")?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "F10",
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );

    await vi.waitFor(() => expect(menuItem(m.activity_mark_read())).toBeDefined());
    expect(onselect).not.toHaveBeenCalled();

    await unmount(harness);
  });

  it("offers Mark unread on a read row", async () => {
    const { harness } = await rightClick({ ...ENTRY, unread: false });

    expect(menuItem(m.activity_mark_unread())).toBeDefined();
    expect(menuItem(m.activity_mark_read())).toBeUndefined();

    await unmount(harness);
  });
});
