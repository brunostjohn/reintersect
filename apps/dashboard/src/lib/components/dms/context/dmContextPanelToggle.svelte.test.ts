import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import DmContextPanelToggleHarness from "./DmContextPanelToggleHarness.test.svelte";
import { dmContextStorageKey } from "./dmContextOpen.svelte";

const USER_ID = "user_toggle";

const mocks = vi.hoisted(() => ({ capture: vi.fn(), pushState: vi.fn() }));

vi.mock("$app/navigation", () => ({ pushState: mocks.pushState }));
vi.mock("$app/state", () => ({ page: { state: {} } }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user_toggle" }),
}));

const stored = () => JSON.parse(localStorage.getItem(dmContextStorageKey(USER_ID)) ?? "null");

const toggleIn = (container: HTMLElement) => {
  const toggle = container.querySelector<HTMLButtonElement>("[data-dm-context-toggle]");

  if (toggle === null) throw new Error("The DM panel toggle did not render");

  return toggle;
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  mocks.capture.mockClear();
});

describe("the DM panel toggle", () => {
  it("is the agents panel toggle, labelled and pressed like it", () => {
    const { container } = render(DmContextPanelToggleHarness);
    const toggle = toggleIn(container);

    expect(toggle.getAttribute("aria-label")).toBe("Toggle panel");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
  });

  it("opens and closes the panel, remembering it and reporting only the open", async () => {
    const { container } = render(DmContextPanelToggleHarness);
    const toggle = toggleIn(container);

    await fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(stored()).toEqual({ open: true });
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("dm_context_panel_opened", {
      placement: "side",
    });

    await fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(stored()).toEqual({ open: false });
    expect(mocks.capture).toHaveBeenCalledOnce();
  });

  it("comes back open after a reload", () => {
    localStorage.setItem(dmContextStorageKey(USER_ID), JSON.stringify({ open: true }));

    const { container } = render(DmContextPanelToggleHarness);

    expect(toggleIn(container).getAttribute("aria-pressed")).toBe("true");
  });
});
