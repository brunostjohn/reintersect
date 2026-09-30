// @vitest-environment jsdom

import { detectPlatform } from "@tanstack/svelte-hotkeys";
import { cleanup, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { composerState } from "$lib/components/composer/composerState.svelte";
import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
import { paletteState } from "$lib/components/palette/paletteState.svelte";
import AppStartupInteractions from "./AppStartupInteractions.svelte";

const mocks = vi.hoisted(() => ({
  startup: undefined as { pending: boolean } | undefined,
  idle: undefined as { current: boolean } | undefined,
  composerMounted: vi.fn(),
  paletteMounted: vi.fn(),
}));
const startup = $state({ pending: true });
const idle = $state({ current: false });

vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartup: () => mocks.startup }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("$lib/stores/activeCircle.svelte", () => ({
  useActiveCircle: () => ({ circleId: "circle-test" }),
}));
vi.mock("$lib/hooks", () => ({
  useIdleArmed: () => mocks.idle,
  useIsDesktop: () => ({ current: false }),
}));
vi.mock("$lib/components/composer/Composer.svelte", () => ({
  default: () => {
    mocks.composerMounted();
    return undefined;
  },
}));
vi.mock("$lib/components/palette/CommandPalette.svelte", () => ({
  default: () => {
    mocks.paletteMounted();
    return undefined;
  },
}));
vi.mock("$lib/components/DesktopHistoryNavigation.svelte", () => ({ default: () => undefined }));

beforeEach(() => {
  startup.pending = true;
  idle.current = false;
  mocks.startup = startup;
  mocks.idle = idle;
  composerState.open = false;
  paletteState.close();
  dialogHandoff.settle();
  vi.clearAllMocks();
});

afterEach(() => cleanup());

const keydown = (key: string, modifiers: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...modifiers,
  });
  document.dispatchEvent(event);
  flushSync();
  return event;
};

test("keeps app shortcuts disabled until startup releases", () => {
  render(AppStartupInteractions);

  const shiftN = keydown("N", { shiftKey: true });
  const mod = detectPlatform() === "mac" ? { metaKey: true } : { ctrlKey: true };
  const modK = keydown("k", mod);

  expect(composerState.open).toBe(false);
  expect(paletteState.open).toBe(false);
  expect(shiftN.defaultPrevented).toBe(false);
  expect(modK.defaultPrevented).toBe(false);

  if (!mocks.startup) throw new Error("Expected startup context");
  mocks.startup.pending = false;
  flushSync();

  expect(keydown("N", { shiftKey: true }).defaultPrevented).toBe(true);
  expect(composerState.open).toBe(true);
  expect(keydown("k", mod).defaultPrevented).toBe(true);
  expect(composerState.open).toBe(false);
  expect(paletteState.open).toBe(true);
});

test("defers open portal components and preserves their queued state", () => {
  composerState.open = true;
  render(AppStartupInteractions);

  expect(mocks.composerMounted).not.toHaveBeenCalled();
  expect(mocks.paletteMounted).not.toHaveBeenCalled();

  if (!mocks.startup) throw new Error("Expected startup context");
  mocks.startup.pending = false;
  flushSync();

  expect(mocks.composerMounted).toHaveBeenCalledOnce();

  composerState.open = false;
  paletteState.open = true;
  flushSync();

  expect(mocks.paletteMounted).toHaveBeenCalledOnce();
});
