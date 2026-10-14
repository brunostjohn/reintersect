import type { NavigationTarget } from "@sveltejs/kit";
import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it } from "vitest";
import Harness from "./SidebarSwapHarness.test.svelte";
import {
  crossesSettings,
  keepSidebarFocus,
  sidebarShowsSettings,
} from "./sidebarSwapNavigation.ts";

const ORIGIN = "https://app.reintersect.test";
const CIRCLE = new URL("/circles/design", ORIGIN);
const SETTINGS = new URL("/settings/profile", ORIGIN);

const goingTo = (path: string, id: NavigationTarget["route"]["id"]): NavigationTarget => ({
  url: new URL(path, ORIGIN),
  route: { id },
  params: {},
  scroll: null,
});

const TO_SETTINGS = goingTo("/settings/profile", "/(app)/settings/profile");
const TO_OTHER_SETTINGS = goingTo("/settings/notifications", "/(app)/settings/notifications");
const TO_CIRCLE = goingTo("/circles/design", "/(app)/circles/[slug]");
const TO_OTHER_CIRCLE = goingTo("/circles/launch", "/(app)/circles/[slug]");
const TO_SIGN_IN = goingTo("/auth", "/auth");
const TO_NOWHERE = goingTo("/settings/missing", null);

const swap = () => document.querySelector<HTMLElement>("[data-sidebar-swap]");

const shown = () => swap()?.dataset.sidebarSwapShown;

const moving = () => swap()?.hasAttribute("data-sidebar-swap-moving");

const button = (name: string) => screen.getByRole("button", { name, hidden: true });

const click = () => document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));

const press = () =>
  document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));

afterEach(() => {
  cleanup();
});

describe("sidebarShowsSettings", () => {
  it.each([
    { name: "a circle at rest", current: CIRCLE, target: null, expected: false },
    { name: "settings at rest", current: SETTINGS, target: null, expected: true },
    { name: "a circle heading to settings", current: CIRCLE, target: TO_SETTINGS, expected: true },
    {
      name: "settings heading back to a circle",
      current: SETTINGS,
      target: TO_CIRCLE,
      expected: false,
    },
    { name: "settings leaving the app", current: SETTINGS, target: TO_SIGN_IN, expected: true },
    { name: "settings heading to no route", current: SETTINGS, target: TO_NOWHERE, expected: true },
  ])("follows $name", ({ current, target, expected }) => {
    expect(sidebarShowsSettings({ current, target })).toBe(expected);
  });
});

describe("crossesSettings", () => {
  it.each([
    { name: "into settings", from: TO_CIRCLE, to: TO_SETTINGS, expected: true },
    { name: "back to the app", from: TO_SETTINGS, to: TO_CIRCLE, expected: true },
    { name: "between circles", from: TO_CIRCLE, to: TO_OTHER_CIRCLE, expected: false },
    { name: "between settings pages", from: TO_SETTINGS, to: TO_OTHER_SETTINGS, expected: false },
    { name: "a first load", from: null, to: TO_SETTINGS, expected: false },
  ])("is $expected $name", ({ from, to, expected }) => {
    expect(crossesSettings({ from, to })).toBe(expected);
  });
});

describe("the sidebar follows navigation intent", () => {
  it("shows settings while the navigation is still loading the page", async () => {
    const view = render(Harness, {
      inSettings: sidebarShowsSettings({ current: CIRCLE, target: null }),
    });

    click();
    await view.rerender({
      inSettings: sidebarShowsSettings({ current: CIRCLE, target: TO_SETTINGS }),
    });

    expect(shown()).toBe("settings");
    expect(moving()).toBe(true);
  });

  it("swaps back when the navigation is cancelled", async () => {
    const view = render(Harness, {
      inSettings: sidebarShowsSettings({ current: CIRCLE, target: null }),
    });

    click();
    await view.rerender({
      inSettings: sidebarShowsSettings({ current: CIRCLE, target: TO_SETTINGS }),
    });
    await view.rerender({ inSettings: sidebarShowsSettings({ current: CIRCLE, target: null }) });

    expect(shown()).toBe("app");
    expect(moving()).toBe(true);
  });

  it("never touches the sidebar for a navigation inside the app", async () => {
    const view = render(Harness, {
      inSettings: sidebarShowsSettings({ current: CIRCLE, target: null }),
    });

    click();
    await view.rerender({
      inSettings: sidebarShowsSettings({ current: CIRCLE, target: TO_OTHER_CIRCLE }),
    });
    await view.rerender({
      inSettings: sidebarShowsSettings({ current: TO_OTHER_CIRCLE.url, target: null }),
    });

    expect(shown()).toBe("app");
    expect(moving()).toBe(false);
  });
});

describe("keepSidebarFocus", () => {
  it("puts focus back on the shown side's current item after a keyboard swap's route reset", async () => {
    render(Harness, { inSettings: true });

    button("Back to app").focus();
    press();
    await tick();

    const restore = keepSidebarFocus();

    button("Back to app").blur();
    restore?.();

    expect(document.activeElement).toBe(button("Profile"));
  });

  it("does nothing after a pointer swap", async () => {
    render(Harness, { inSettings: true });

    button("Back to app").focus();
    click();
    await tick();

    expect(swap()?.dataset.sidebarSwapInput).toBe("pointer");
    expect(keepSidebarFocus()).toBeUndefined();
  });

  it("leaves focus alone when it wasn't in the sidebar", async () => {
    render(Harness, { inSettings: true });

    button("Page").focus();
    press();
    await tick();

    expect(keepSidebarFocus()).toBeUndefined();
  });

  it("doesn't take focus back from something that claimed it", async () => {
    render(Harness, { inSettings: true });

    button("Back to app").focus();
    press();
    await tick();

    const restore = keepSidebarFocus();

    button("Page").focus();
    restore?.();

    expect(document.activeElement).toBe(button("Page"));
  });
});
