import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
import ActivityViewportPlayground from "./ActivityViewportPlayground.svelte";
import ActivityViewportSwapHarness from "./ActivityViewportSwapHarness.test.svelte";
import { getActivityTargets } from "./activityTargets";
import { afterNextPaint } from "./sidebarSwapNavigation.ts";

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const scrollTo = vi.fn();

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function boundingRect(
    this: HTMLElement,
  ) {
    const index = this.dataset.sidebarActivity?.split(":")[1];
    const top = index === undefined ? 0 : Number(index) * 36 - 200;
    const height = index === undefined ? 180 : 32;
    return {
      top,
      bottom: top + height,
      height,
      width: 288,
      left: 0,
      right: 288,
      x: 0,
      y: top,
      toJSON: () => ({}),
    };
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(180);
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(864);
  vi.spyOn(HTMLElement.prototype, "scrollTop", "get").mockReturnValue(200);
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false })),
  );
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: scrollTo });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("sidebar offscreen activity", () => {
  it("prioritizes unread in both directions, leads with the nearer one, centers the destination, and keeps read markers", async () => {
    const { container } = render(ActivityViewportPlayground);
    const viewport = container.querySelector<HTMLElement>('[data-sidebar="content"]');
    if (!viewport) throw new Error("Missing viewport");

    const above = await screen.findByRole("button", { name: "Show new activity above" });

    expect(screen.queryByRole("button", { name: "Show new activity below" })).toBeNull();
    await fireEvent.click(above);
    expect(scrollTo).toHaveBeenCalledWith({ top: -2, behavior: "smooth" });
    expect(getActivityTargets(viewport).above?.node.dataset.sidebarActivity).toBe("circle:2");
    expect(getActivityTargets(viewport).below?.node.dataset.sidebarActivity).toBe("circle:20");
    expect(document.activeElement).toBe(
      getActivityTargets(viewport).above?.node.querySelector("button"),
    );
    expect(analytics.capture).toHaveBeenCalledWith("sidebar_activity_navigation_requested", {
      direction: "above",
      strength: "unread",
    });
    expect(getActivityTargets(viewport).above?.unread).toBe(true);
    expect(getActivityTargets(viewport).below?.unread).toBe(true);
  });

  it("updates strength as unread clears and ignores collapsed or visible duplicate rows", async () => {
    const { container } = render(ActivityViewportPlayground);
    const viewport = container.querySelector<HTMLElement>('[data-sidebar="content"]');
    if (!viewport) throw new Error("Missing viewport");
    for (const id of ["circle:2", "circle:20"]) {
      const unread = viewport.querySelector<HTMLElement>(`[data-sidebar-activity="${id}"]`);
      if (!unread) throw new Error(`Missing ${id}`);
      unread.dataset.sidebarUnread = "false";
    }

    await screen.findByRole("button", { name: "Show new activity below" });
    expect(getActivityTargets(viewport).above?.node.dataset.sidebarActivity).toBe("circle:0");
    expect(getActivityTargets(viewport).below?.node.dataset.sidebarActivity).toBe("circle:12");
    const ambient = viewport.querySelector<HTMLElement>('[data-sidebar-activity="circle:12"]');
    if (!ambient) throw new Error("Missing ambient");
    ambient.hidden = true;
    expect(getActivityTargets(viewport).below?.node.dataset.sidebarActivity).toBe("circle:23");
    const duplicate = viewport.querySelector<HTMLElement>('[data-sidebar-activity="circle:8"]');
    if (!duplicate) throw new Error("Missing duplicate");
    duplicate.dataset.sidebarActivity = "circle:23";
    duplicate.dataset.sidebarAmbient = "true";
    duplicate.getBoundingClientRect = () => new DOMRect(0, 88, 288, 32);

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /activity below/ })).toBeNull(),
    );
    expect(await screen.findByRole("button", { name: "Show new activity above" })).toBeTruthy();
  });

  it("uses instant scrolling for reduced motion and removes indicators when activity is in view", async () => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const { container } = render(ActivityViewportPlayground, { state: "ambient" });
    const viewport = container.querySelector<HTMLElement>('[data-sidebar="content"]');
    if (!viewport) throw new Error("Missing viewport");
    await fireEvent.click(await screen.findByRole("button", { name: "Show new activity below" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 358, behavior: "instant" });

    vi.spyOn(viewport, "scrollTop", "get").mockReturnValue(0);
    vi.spyOn(viewport, "clientHeight", "get").mockReturnValue(900);
    await fireEvent.scroll(viewport);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /activity (above|below)/ })).toBeNull(),
    );
  });

  it("follows the scroll partway but always rests fully in view when activity sits just past the fold", async () => {
    const { container } = render(ActivityViewportPlayground, { state: "fold", frame: "phone" });
    const viewport = container.querySelector<HTMLElement>('[data-sidebar="content"]');
    if (!viewport) throw new Error("Missing viewport");
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 288, 480);

    const below = await screen.findByRole("button", { name: "Show new activity below" });
    const arrival = () => Number(below.style.getPropertyValue("--pill-arrival"));

    await waitFor(() => expect(arrival()).toBe(1));
    await fireEvent.scroll(viewport);
    expect(arrival()).toBeCloseTo(20 / 48);
    await waitFor(() => expect(arrival()).toBe(1));
  });

  it("stops reading the rows while settings covers the app side and reads them again on return", async () => {
    const { container, rerender } = render(ActivityViewportSwapHarness, { inSettings: true });
    const pillSlot = () =>
      container.querySelector('[data-activity-pill="above"]')?.parentElement ?? null;

    await afterNextPaint();
    await afterNextPaint();

    expect(pillSlot()?.getAttribute("aria-hidden")).toBe("true");

    await rerender({ inSettings: false });

    expect(await screen.findByRole("button", { name: "Show new activity above" })).toBeTruthy();
    expect(pillSlot()?.hasAttribute("aria-hidden")).toBe(false);
  });

  it.each(["empty", "loading", "error"] as const)(
    "does not invent activity for %s data",
    (state) => {
      render(ActivityViewportPlayground, { state });
      expect(screen.queryByRole("button", { name: /activity/ })).toBeNull();
    },
  );
});
