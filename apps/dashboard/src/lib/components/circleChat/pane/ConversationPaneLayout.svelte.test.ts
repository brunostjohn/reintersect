import type { CirclePaneKind } from "./types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { PANEL_MIN_PERCENT } from "$lib/preferences/conversationPanel.svelte";
import ConversationPaneLayoutHarness from "./ConversationPaneLayoutHarness.test.svelte";
import { circlePaneStorageKey, THREAD_PANE_DEFAULT_PERCENT } from "./paneWidth.svelte";

const USER_ID = "user_kai";
const SAVED_THREAD_PERCENT = 52;
const SAVED_ABOUT_PERCENT = 30;
const KEYBOARD_STEP_PERCENT = 10;

const mountLayout = () => {
  const harness = mount(ConversationPaneLayoutHarness, {
    target: document.body,
    context: new Map([[AUTH_CTX_KEY, { userId: USER_ID }]]),
  });

  flushSync();

  return harness;
};

const paneMounted = async () => {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  flushSync();
};

const sidePaneSize = () => {
  const host = document.body.querySelector("[data-circle-pane-host]");
  const pane = host?.closest<HTMLElement>("[data-pane]");

  return pane ? Number(pane.style.flexGrow) : undefined;
};

const saveSize = (kind: CirclePaneKind, size: number) => {
  localStorage.setItem(circlePaneStorageKey(kind, USER_ID), JSON.stringify({ size }));
};

const savedSize = (kind: CirclePaneKind) => {
  const stored = localStorage.getItem(circlePaneStorageKey(kind, USER_ID));

  return stored === null ? undefined : JSON.parse(stored)?.size;
};

const widenByKeyboard = () => {
  const handle = document.body.querySelector<HTMLElement>("[data-pane-resizer]");

  handle?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  handle?.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowLeft", bubbles: true }));
  flushSync();
};

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe("ConversationPaneLayout", () => {
  it("opens a thread at the default width without saving it", async () => {
    const harness = mountLayout();

    harness.open("post-launch");
    flushSync();
    await paneMounted();

    expect(document.body.querySelector("[data-test-pane='side']")).not.toBeNull();
    expect(sidePaneSize()).toBe(THREAD_PANE_DEFAULT_PERCENT);
    expect(savedSize("conversation")).toBeUndefined();

    await unmount(harness);
  });

  it("opens a thread at the width the member saved last time", async () => {
    saveSize("conversation", SAVED_THREAD_PERCENT);

    const harness = mountLayout();

    harness.open("post-launch");
    flushSync();
    await paneMounted();

    expect(sidePaneSize()).toBe(SAVED_THREAD_PERCENT);

    await unmount(harness);
  });

  it("opens About at the smallest width the first time", async () => {
    saveSize("conversation", SAVED_THREAD_PERCENT);

    const harness = mountLayout();

    harness.openAbout();
    flushSync();
    await paneMounted();

    expect(document.body.querySelector("[data-test-about]")).not.toBeNull();
    expect(sidePaneSize()).toBe(PANEL_MIN_PERCENT);
    expect(savedSize("about")).toBeUndefined();

    await unmount(harness);
  });

  it("swaps a thread for About in the same open slot, each at its own width", async () => {
    saveSize("conversation", SAVED_THREAD_PERCENT);
    saveSize("about", SAVED_ABOUT_PERCENT);

    const harness = mountLayout();

    harness.open("post-launch");
    flushSync();
    await paneMounted();

    expect(document.body.querySelector("[data-test-post='post-launch']")).not.toBeNull();
    expect(sidePaneSize()).toBe(SAVED_THREAD_PERCENT);

    harness.openAbout();
    flushSync();
    await paneMounted();

    expect(document.body.querySelector("[data-test-post]")).toBeNull();
    expect(document.body.querySelector("[data-test-about]")).not.toBeNull();
    expect(sidePaneSize()).toBe(SAVED_ABOUT_PERCENT);

    harness.open("post-launch");
    flushSync();
    await paneMounted();

    expect(sidePaneSize()).toBe(SAVED_THREAD_PERCENT);

    await unmount(harness);
  });

  it("restores and hides a pane in place, without the open or close motion", async () => {
    const harness = mountLayout();

    await paneMounted();
    harness.restore("post-launch");
    flushSync();
    await paneMounted();

    expect(document.body.querySelector("[data-test-post='post-launch']")).not.toBeNull();
    expect(sidePaneSize()).toBe(THREAD_PANE_DEFAULT_PERCENT);
    expect(document.body.querySelector("[data-pane-animating]")).toBeNull();

    harness.hide();
    flushSync();

    expect(document.body.querySelector("[data-test-pane]")).toBeNull();
    expect(document.body.querySelector("[data-pane-animating]")).toBeNull();

    await unmount(harness);
  });

  it("slides a pane the member opens", async () => {
    const harness = mountLayout();

    await paneMounted();
    harness.open("post-launch");
    flushSync();
    await paneMounted();

    expect(document.body.querySelector("[data-pane-animating='open']")).not.toBeNull();

    await unmount(harness);
  });

  it("saves a resize only under the pane the member resized", async () => {
    const harness = mountLayout();

    harness.open("post-launch");
    flushSync();
    await paneMounted();
    widenByKeyboard();

    const threadSize = THREAD_PANE_DEFAULT_PERCENT + KEYBOARD_STEP_PERCENT;

    expect(sidePaneSize()).toBe(threadSize);
    expect(savedSize("conversation")).toBe(threadSize);
    expect(savedSize("about")).toBeUndefined();

    harness.openAbout();
    flushSync();
    await paneMounted();

    expect(sidePaneSize()).toBe(PANEL_MIN_PERCENT);

    widenByKeyboard();

    const aboutSize = PANEL_MIN_PERCENT + KEYBOARD_STEP_PERCENT;

    expect(savedSize("about")).toBe(aboutSize);
    expect(savedSize("conversation")).toBe(threadSize);

    await unmount(harness);
  });
});
