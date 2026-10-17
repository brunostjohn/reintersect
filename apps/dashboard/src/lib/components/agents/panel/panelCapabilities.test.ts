import type { AppTabState, PanelTabRow } from "./types.ts";
import { describe, expect, it, vi } from "vitest";
import { panelCapabilitiesOf, restoredTabCapabilities, withAppTabTitle } from "./panelCapabilities";
import { panelTabKindAvailable } from "./tabKinds.ts";

vi.mock("$lib/hooks/useIsDesktop.svelte", () => ({ useIsDesktop: () => ({ current: false }) }));

const appTab = (availability: AppTabState["availability"], title = "App"): AppTabState => ({
  availability,
  title,
});

const capabilitiesFor = (state: AppTabState) =>
  panelCapabilitiesOf({ conversationType: "claudeCode", activity: true, appTab: state });

const appRow = (title: string) =>
  ({
    id: "tab-app",
    memberId: "member-1",
    conversationId: "conversation-1",
    kind: "app",
    targetId: null,
    path: null,
    title,
    position: "a0",
    createdAt: 0,
    updatedAt: 0,
  }) as PanelTabRow;

describe("App tab gating", () => {
  it("leaves App out of the menu and drops its tab when the conversation has no app preview", () => {
    const capabilities = capabilitiesFor(appTab("absent"));

    expect(panelTabKindAvailable("app", capabilities)).toBe(false);
    expect(
      panelTabKindAvailable("app", restoredTabCapabilities(capabilities, appTab("absent"))),
    ).toBe(false);
  });

  it("offers App once the conversation has an app preview", () => {
    const capabilities = capabilitiesFor(appTab("available"));

    expect(panelTabKindAvailable("app", capabilities)).toBe(true);
    expect(
      panelTabKindAvailable("app", restoredTabCapabilities(capabilities, appTab("available"))),
    ).toBe(true);
  });

  it("keeps a restored App tab in the strip while the previews load, without offering a new one", () => {
    const capabilities = capabilitiesFor(appTab("pending"));

    expect(panelTabKindAvailable("app", capabilities)).toBe(false);
    expect(
      panelTabKindAvailable("app", restoredTabCapabilities(capabilities, appTab("pending"))),
    ).toBe(true);
  });
});

describe("withAppTabTitle", () => {
  it("names the App tab after the conversation's only app", () => {
    expect(withAppTabTitle(appRow("App"), appTab("available", "Standup Poll")).title).toBe(
      "Standup Poll",
    );
  });

  it("keeps App for several apps and a title the member chose", () => {
    expect(withAppTabTitle(appRow("App"), appTab("available", "App")).title).toBe("App");
    expect(withAppTabTitle(appRow("Polls"), appTab("available", "Standup Poll")).title).toBe(
      "Polls",
    );
  });
});
