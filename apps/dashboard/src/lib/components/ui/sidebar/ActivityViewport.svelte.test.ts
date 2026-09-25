import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
import ActivityViewportPlayground from "./ActivityViewportPlayground.svelte";
import { getActivityTargets } from "./activityTargets";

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
  it("prioritizes unread in both directions, centers the destination, and keeps read markers", async () => {
    const { container } = render(ActivityViewportPlayground);
    const viewport = container.querySelector<HTMLElement>('[data-sidebar="content"]');
    if (!viewport) throw new Error("Missing viewport");

    await fireEvent.click(await screen.findByRole("button", { name: "Show new activity below" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 646, behavior: "smooth" });
    expect(getActivityTargets(viewport).above?.node.dataset.sidebarActivity).toBe("circle:2");
    expect(getActivityTargets(viewport).below?.node.dataset.sidebarActivity).toBe("circle:20");
    expect(document.activeElement).toBe(
      getActivityTargets(viewport).below?.node.querySelector("button"),
    );
    expect(analytics.capture).toHaveBeenCalledWith("sidebar_activity_navigation_requested", {
      direction: "below",
      strength: "unread",
    });
    expect(getActivityTargets(viewport).below?.unread).toBe(true);
  });

  it("updates strength as unread clears and ignores collapsed or visible duplicate rows", async () => {
    const { container } = render(ActivityViewportPlayground);
    const viewport = container.querySelector<HTMLElement>('[data-sidebar="content"]');
    if (!viewport) throw new Error("Missing viewport");
    const unread = viewport.querySelector<HTMLElement>('[data-sidebar-activity="circle:20"]');
    if (!unread) throw new Error("Missing unread");
    unread.dataset.sidebarUnread = "false";

    await screen.findByRole("button", { name: "Show new activity below" });
    expect(getActivityTargets(viewport).below?.node.dataset.sidebarActivity).toBe("circle:12");
    const ambient = viewport.querySelector<HTMLElement>('[data-sidebar-activity="circle:12"]');
    if (!ambient) throw new Error("Missing ambient");
    ambient.hidden = true;
    expect(getActivityTargets(viewport).below?.node.dataset.sidebarActivity).toBe("circle:23");
    const duplicate = viewport.querySelector<HTMLElement>('[data-sidebar-activity="circle:8"]');
    if (!duplicate) throw new Error("Missing duplicate");
    duplicate.dataset.sidebarActivity = "circle:23";
    duplicate.dataset.sidebarAmbient = "true";
    vi.spyOn(duplicate, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 88, 288, 32));

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /activity below/ })).toBeNull(),
    );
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

  it.each(["empty", "loading", "error"] as const)(
    "does not invent activity for %s data",
    (state) => {
      render(ActivityViewportPlayground, { state });
      expect(screen.queryByRole("button", { name: /activity/ })).toBeNull();
    },
  );
});
