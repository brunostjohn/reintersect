import { cleanup, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import Harness from "./SidebarSwapHarness.test.svelte";
import { afterNextPaint } from "./sidebarSwapNavigation.ts";

type Layer = "app" | "settings";

type Input = "pointer" | "shortcut" | "enter" | "cmd" | "shift";

const HIDDEN = { inert: false, ariaHidden: "true" };
const PRESENT = { inert: false, ariaHidden: "false" };
const SLIDING = { moving: true, instant: false };
const CUT = { moving: false, instant: true };
const AT_REST = { moving: false, instant: false };

const swap = () => document.querySelector<HTMLElement>("[data-sidebar-swap]");

const layer = (name: Layer) =>
  document.querySelector<HTMLElement>(`[data-sidebar-swap-layer="${name}"]`);

const standing = (name: Layer) => ({
  inert: layer(name)?.hasAttribute("inert"),
  ariaHidden: layer(name)?.getAttribute("aria-hidden"),
});

const motion = () => ({
  moving: swap()?.hasAttribute("data-sidebar-swap-moving"),
  instant: swap()?.hasAttribute("data-sidebar-swap-instant"),
});

const button = (name: string) => screen.getByRole("button", { name, hidden: true });

const settingsTree = () => screen.queryByRole("navigation", { name: "Settings", hidden: true });

const probe = () => screen.getByTestId("sidebar-swap-probe");

const appHidden = () => probe().hasAttribute("data-app-hidden");

const appSide = () => ({
  still: probe().hasAttribute("data-app-still"),
  departure: probe().dataset.appDeparture,
});

const CIRCLE_URL = new URL("http://localhost/circles/product/board");
const SETTINGS_URL = new URL("http://localhost/settings/profile");

const KEYS = {
  shortcut: { key: ",", metaKey: true },
  enter: { key: "Enter" },
  cmd: { key: "Meta", metaKey: true },
  shift: { key: "Shift", shiftKey: true },
} as const;

const perform = (input: Input) =>
  input === "pointer"
    ? document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }))
    : document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...KEYS[input] }));

const endTransition = (target: Element | null, propertyName: string) =>
  target?.dispatchEvent(
    Object.assign(new Event("transitionend", { bubbles: true }), { propertyName }),
  );

afterEach(() => {
  cleanup();
});

describe("SidebarSwap", () => {
  it("keeps both sides mounted on a direct load, with the app side hidden and unanimated", () => {
    render(Harness, { inSettings: true });

    expect(screen.getByRole("navigation", { name: "Settings" })).toBeTruthy();
    expect(standing("settings")).toEqual(PRESENT);
    expect(standing("app")).toEqual(HIDDEN);
    expect(swap()?.dataset.sidebarSwapShown).toBe("settings");
    expect(motion()).toEqual(AT_REST);
  });

  it("slides to settings after a click and drops will-change once the incoming fade ends", async () => {
    const view = render(Harness);

    perform("pointer");
    await view.rerender({ inSettings: true });

    expect(swap()?.dataset.sidebarSwapShown).toBe("settings");
    expect(standing("app")).toEqual(HIDDEN);
    expect(standing("settings")).toEqual(PRESENT);
    expect(motion()).toEqual(SLIDING);

    endTransition(button("Profile"), "opacity");
    endTransition(layer("settings"), "transform");
    endTransition(layer("app"), "opacity");
    await tick();

    expect(motion()).toEqual(SLIDING);

    endTransition(layer("settings"), "opacity");
    await tick();

    expect(motion()).toEqual(AT_REST);
  });

  it("hands the choreography timings to the stylesheet", () => {
    render(Harness);

    const timings = ["duration", "fade", "blur"].map((name) =>
      swap()?.style.getPropertyValue(`--sidebar-swap-${name}`),
    );

    expect(timings).toEqual(["210ms", "120ms", "120ms"]);
  });

  it("leaves hiding to the stylesheet, with no inline visibility, pointer-events or inert", async () => {
    const view = render(Harness);

    perform("pointer");
    await view.rerender({ inSettings: true });
    perform("enter");
    await view.rerender({ inSettings: false });

    for (const name of ["app", "settings"] as const) {
      expect(layer(name)?.getAttribute("style")).toBeNull();
      expect(layer(name)?.hasAttribute("inert")).toBe(false);
    }

    expect(swap()?.dataset.sidebarSwapShown).toBe("app");
    expect(standing("settings")).toEqual(HIDDEN);
  });

  it("tells the page which input drove the last swap", async () => {
    render(Harness);

    expect(swap()?.dataset.sidebarSwapInput).toBe("pointer");

    perform("enter");
    await tick();

    expect(swap()?.dataset.sidebarSwapInput).toBe("keyboard");

    perform("pointer");
    await tick();

    expect(swap()?.dataset.sidebarSwapInput).toBe("pointer");
  });

  it("settles on its own when no transitionend ever arrives", async () => {
    const view = render(Harness);

    perform("pointer");
    await view.rerender({ inSettings: true });

    expect(motion()).toEqual(SLIDING);

    await vi.waitFor(() => expect(motion()).toEqual(AT_REST), { timeout: 1000 });
  });

  it("settles on its own under reduced motion too", async () => {
    const view = render(Harness, { reducedMotion: true });

    perform("pointer");
    await view.rerender({ inSettings: true });

    expect(motion()).toEqual(SLIDING);

    await vi.waitFor(() => expect(motion()).toEqual(AT_REST), { timeout: 1000 });
  });

  it("slides back to the app the other way", async () => {
    const view = render(Harness, { inSettings: true });

    perform("pointer");
    await view.rerender({ inSettings: false });

    expect(swap()?.dataset.sidebarSwapShown).toBe("app");
    expect(standing("app")).toEqual(PRESENT);
    expect(standing("settings")).toEqual(HIDDEN);
    expect(motion()).toEqual(SLIDING);
    expect(screen.getByRole("navigation", { name: "App" })).toBeTruthy();
  });

  it("mounts only the app side outside settings, with an empty settings layer to slide in", () => {
    render(Harness);

    expect(screen.getByRole("navigation", { name: "App" })).toBeTruthy();
    expect(settingsTree()).toBeNull();
    expect(layer("settings")?.childElementCount).toBe(0);
    expect(standing("settings")).toEqual(HIDDEN);
  });

  it("mounts settings, still hidden, while the Settings entry is armed and lets it go after", async () => {
    const view = render(Harness);

    await view.rerender({ armed: true });
    await tick();

    expect(settingsTree()).toBeTruthy();
    expect(standing("settings")).toEqual(HIDDEN);
    expect(swap()?.dataset.sidebarSwapShown).toBe("app");
    expect(motion()).toEqual(AT_REST);

    await view.rerender({ armed: false });
    await tick();

    expect(settingsTree()).toBeNull();
  });

  it("slides into the settings tree the arm already built instead of rebuilding it", async () => {
    const view = render(Harness, { armed: true });
    await tick();
    const profile = button("Profile");

    perform("pointer");
    await view.rerender({ inSettings: true });

    expect(button("Profile")).toBe(profile);
    expect(motion()).toEqual(SLIDING);
  });

  it("keeps the app tree across a round trip and lets settings go once the swap back settles", async () => {
    const view = render(Harness);
    const home = button("Home");

    perform("pointer");
    await view.rerender({ inSettings: true });
    await view.rerender({ inSettings: false });

    expect(button("Home")).toBe(home);
    expect(settingsTree()).toBeTruthy();

    endTransition(layer("app"), "opacity");
    await tick();

    expect(settingsTree()).toBeNull();
    expect(document.querySelectorAll("[data-sidebar-swap-layer]")).toHaveLength(2);
  });

  it("drops settings at once on a keyboard swap back, with nothing left to fade", async () => {
    const view = render(Harness, { inSettings: true });

    perform("enter");
    await view.rerender({ inSettings: false });

    expect(motion()).toEqual(CUT);
    expect(settingsTree()).toBeNull();
  });

  it("keeps settings while it is armed after a swap back settles", async () => {
    const view = render(Harness, { inSettings: true, armed: true });
    await tick();

    perform("pointer");
    await view.rerender({ inSettings: false });
    endTransition(layer("app"), "opacity");
    await tick();

    expect(motion()).toEqual(AT_REST);
    expect(settingsTree()).toBeTruthy();
  });

  it("holds the app side on the page it left while it slides out, then lets it settle unanimated", async () => {
    const view = render(Harness, { appUrl: CIRCLE_URL });

    expect(appSide()).toEqual({ still: false, departure: undefined });

    perform("pointer");
    await view.rerender({ inSettings: true });
    await view.rerender({ appUrl: SETTINGS_URL });

    expect(appSide()).toEqual({ still: true, departure: "/circles/product/board" });

    endTransition(layer("settings"), "opacity");
    await tick();

    expect(appSide()).toEqual({ still: true, departure: undefined });
  });

  it("keeps the app side still while it slides back in, and lets it move once it settles", async () => {
    const view = render(Harness, { inSettings: true, appUrl: SETTINGS_URL });

    perform("pointer");
    await view.rerender({ inSettings: false });

    expect(appSide()).toEqual({ still: true, departure: undefined });

    endTransition(layer("app"), "opacity");
    await tick();

    expect(appSide()).toEqual({ still: false, departure: undefined });
  });

  it("holds nothing on a keyboard swap, which cuts straight across", async () => {
    const view = render(Harness, { appUrl: CIRCLE_URL });

    perform("shortcut");
    await view.rerender({ inSettings: true });

    expect(motion()).toEqual(CUT);
    expect(appSide()).toEqual({ still: true, departure: undefined });
  });

  it("tells the app side when settings hides it, and never below the docked width", async () => {
    const view = render(Harness);

    expect(appHidden()).toBe(false);

    await view.rerender({ inSettings: true });

    expect(appHidden()).toBe(true);

    await view.rerender({ docked: false });

    expect(appHidden()).toBe(false);
  });

  it.each<{ name: string; inputs: Input[]; expected: typeof SLIDING }>([
    { name: "a keyboard shortcut cuts straight across", inputs: ["shortcut"], expected: CUT },
    { name: "Enter on a sidebar row cuts straight across", inputs: ["enter"], expected: CUT },
    { name: "a click slides", inputs: ["pointer"], expected: SLIDING },
    { name: "a click with Cmd held still slides", inputs: ["cmd", "pointer"], expected: SLIDING },
    {
      name: "a modifier pressed after a click still slides",
      inputs: ["pointer", "shift"],
      expected: SLIDING,
    },
    { name: "the latest input wins", inputs: ["shortcut", "pointer"], expected: SLIDING },
    { name: "the latest input wins again", inputs: ["pointer", "enter"], expected: CUT },
  ])("$name", async ({ inputs, expected }) => {
    const view = render(Harness);

    for (const input of inputs) perform(input);
    await view.rerender({ inSettings: true });

    expect(motion()).toEqual(expected);
    expect(standing("settings")).toEqual(PRESENT);
    expect(standing("app")).toEqual(HIDDEN);
  });

  it("cuts across whenever the caller asks for an instant swap", async () => {
    const view = render(Harness);

    perform("pointer");
    await view.rerender({ inSettings: true, instant: true });

    expect(motion()).toEqual(CUT);

    await view.rerender({ inSettings: false, instant: false });

    expect(motion()).toEqual(SLIDING);
  });

  it("marks reduced motion so only the fade runs", async () => {
    const view = render(Harness, { reducedMotion: true });

    expect(swap()?.hasAttribute("data-sidebar-swap-still")).toBe(true);

    perform("pointer");
    await view.rerender({ inSettings: true });

    expect(motion()).toEqual(SLIDING);
  });

  it("moves focus to the incoming side's current item after the next paint on a keyboard swap", async () => {
    const view = render(Harness);

    button("Home").focus();
    perform("enter");
    await view.rerender({ inSettings: true });
    await Promise.resolve();

    expect(document.activeElement).toBe(document.body);

    await vi.waitFor(() => expect(document.activeElement).toBe(button("Profile")));

    button("Back to app").focus();
    perform("enter");
    await view.rerender({ inSettings: false });
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Product")));
  });

  it("lets go of focus on a pointer swap without moving it into the incoming side", async () => {
    const view = render(Harness);

    button("Home").focus();
    perform("pointer");
    await view.rerender({ inSettings: true });
    await afterNextPaint();
    await afterNextPaint();

    expect(document.activeElement).toBe(document.body);
  });

  it("leaves focus alone on a keyboard swap when it was outside the sidebar", async () => {
    const view = render(Harness);
    const page = button("Page");

    page.focus();
    perform("enter");
    await view.rerender({ inSettings: true });
    await afterNextPaint();
    await afterNextPaint();

    expect(document.activeElement).toBe(page);
  });

  it("keeps the app contents, bare and unanimated, below the docked width", async () => {
    const view = render(Harness, { docked: false });

    perform("pointer");
    await view.rerender({ inSettings: true });

    expect(screen.getByRole("navigation", { name: "App" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Settings", hidden: true })).toBeNull();
    expect(swap()).toBeNull();

    await view.rerender({ docked: true });

    expect(swap()?.dataset.sidebarSwapShown).toBe("settings");
    expect(motion()).toEqual(AT_REST);
  });

  it("stays at rest when the props change but the shown side doesn't", async () => {
    const view = render(Harness, { inSettings: true });

    perform("pointer");
    await view.rerender({ reducedMotion: true });
    await view.rerender({ inSettings: true });

    expect(motion()).toEqual(AT_REST);
  });
});
