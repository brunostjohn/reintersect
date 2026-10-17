import type { PanelTabRow } from "$lib/components/agents/panel/types";
import type { CodingPreviewRow } from "./types.ts";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
import { PreviewNavigator, type PreviewNavigatorOptions } from "./previewNavigator.svelte";

const zero = vi.hoisted(() => ({ mutate: vi.fn() }));

const desktop = vi.hoisted(() => ({ app: false }));

const CONVERSATION_ID = "conversation-preview-navigator";

const STOREFRONT = { id: "preview-1", name: "Storefront", port: 5173 } as CodingPreviewRow;

const live = $state({
  previews: [STOREFRONT] as CodingPreviewRow[],
  parts: [] as unknown[],
  turnActive: true,
  mine: true,
  phone: false,
});

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => ({
    get current() {
      return query() === undefined ? undefined : live.previews;
    },
  }),
  useZeroMutation: () => ({ mutate: zero.mutate }),
}));

vi.mock("$lib/hooks/useIsDesktop.svelte", () => ({
  useIsDesktop: () => ({
    get current() {
      return desktop.app;
    },
  }),
}));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const showCall = (toolCallId: string, input: Record<string, unknown>) => ({
  type: "tool-ShowPreview",
  toolCallId,
  state: "output-available",
  input,
});

const browserTab = (overrides: Partial<PanelTabRow> = {}) =>
  ({
    id: "tab-1",
    kind: "browser",
    targetId: STOREFRONT.id,
    title: "Storefront",
    ...overrides,
  }) as PanelTabRow;

const setup = (tabs: PanelTabRow[] = []) => {
  const openTab = vi.fn(() => true);
  const activate = vi.fn();
  const setOpen = vi.fn();
  const navigators: PreviewNavigator[] = [];
  const destroy = $effect.root(() => {
    navigators.push(
      new PreviewNavigator({
        panel: { tabs, openTab, activate, setOpen, conversationType: "reintersect" },
        conversationId: () => CONVERSATION_ID,
        turns: {
          lastAssistantMessageId: "message-1",
          view: () => ({ turnActive: live.turnActive, liveParts: live.parts }),
        } as unknown as PreviewNavigatorOptions["turns"],
        runTriggeredByMe: () => live.mine,
        isPhone: () => live.phone,
      }),
    );
  });
  flushSync();

  const [navigator] = navigators;
  if (!navigator) throw new Error("navigator was not created");

  return { navigator, openTab, activate, setOpen, destroy };
};

beforeEach(() => {
  desktop.app = false;
  zero.mutate.mockReset();
  vi.mocked(analytics.capture).mockReset();
  Object.assign(live, {
    previews: [STOREFRONT],
    parts: [],
    turnActive: true,
    mine: true,
    phone: false,
  });
});

describe("PreviewNavigator auto-open", () => {
  it("opens the preview once for the person who asked while the turn is live", () => {
    const { openTab, destroy } = setup();

    live.parts = [showCall("call-1", { previewId: STOREFRONT.id, path: "/checkout" })];
    flushSync();
    live.parts = [...live.parts, { type: "text", text: "Have a look." }];
    flushSync();

    expect(openTab).toHaveBeenCalledExactlyOnceWith({
      kind: "browser",
      targetId: STOREFRONT.id,
      path: "/checkout",
      title: "Storefront",
    });
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("agent_preview_tab_opened", {
      conversation_id: CONVERSATION_ID,
      agent_kind: "reintersect",
      tab_kind: "browser",
      source: "agent",
    });
    destroy();
  });

  it("leaves the screen alone on a phone or for someone else's turn, and stays quiet afterwards", () => {
    live.phone = true;
    const { openTab, destroy } = setup();

    live.parts = [showCall("call-1", { previewId: STOREFRONT.id })];
    flushSync();
    live.phone = false;
    live.mine = false;
    live.parts = [...live.parts, showCall("call-2", { previewId: STOREFRONT.id })];
    flushSync();
    live.mine = true;
    flushSync();

    expect(openTab).not.toHaveBeenCalled();
    destroy();
  });

  it("ignores a call left over from a turn that already ended", () => {
    live.turnActive = false;
    live.parts = [showCall("call-1", { previewId: STOREFRONT.id })];
    const { openTab, destroy } = setup();

    expect(openTab).not.toHaveBeenCalled();
    destroy();
  });

  it("opens once for several calls that land together, on the latest one", () => {
    const { openTab, destroy } = setup();

    live.parts = [
      showCall("call-1", { previewId: STOREFRONT.id, path: "/cart" }),
      showCall("call-2", { previewId: STOREFRONT.id, path: "/checkout" }),
    ];
    flushSync();

    expect(openTab).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ targetId: STOREFRONT.id, path: "/checkout" }),
    );
    destroy();
  });

  it("waits for the preview to sync before opening it", () => {
    live.previews = [];
    const { openTab, destroy } = setup();

    live.parts = [showCall("call-1", { previewId: STOREFRONT.id })];
    flushSync();

    expect(openTab).not.toHaveBeenCalled();

    live.previews = [STOREFRONT];
    flushSync();

    expect(openTab).toHaveBeenCalledOnce();
    destroy();
  });
});

describe("PreviewNavigator.open", () => {
  it("moves the tab already showing the preview to the requested page and reveals it", () => {
    const { navigator, openTab, activate, setOpen, destroy } = setup([
      browserTab({ path: "/cart" }),
    ]);

    expect(navigator.open({ previewId: STOREFRONT.id, path: "/checkout", source: "card" })).toBe(
      true,
    );
    expect(zero.mutate).toHaveBeenCalledExactlyOnceWith({
      id: "tab-1",
      targetId: STOREFRONT.id,
      path: "/checkout",
      title: "Storefront",
    });
    expect(activate).toHaveBeenCalledExactlyOnceWith("tab-1");
    expect(setOpen).toHaveBeenCalledExactlyOnceWith(true);
    expect(openTab).not.toHaveBeenCalled();
    destroy();
  });

  it("only reveals the tab when no page was asked for or it is already there", () => {
    const { navigator, activate, destroy } = setup([browserTab({ path: "/cart" })]);

    navigator.open({ previewId: STOREFRONT.id, source: "card" });
    navigator.open({ previewId: STOREFRONT.id, path: "/cart", source: "card" });

    expect(zero.mutate).not.toHaveBeenCalled();
    expect(activate).toHaveBeenCalledTimes(2);
    destroy();
  });

  it("fills a blank Browser tab instead of adding another", () => {
    const { navigator, openTab, activate, destroy } = setup([
      browserTab({ id: "tab-blank", targetId: null, title: "Browser" }),
    ]);

    navigator.open({ previewId: STOREFRONT.id, source: "agent" });

    expect(zero.mutate).toHaveBeenCalledExactlyOnceWith({
      id: "tab-blank",
      targetId: STOREFRONT.id,
      path: "/",
      title: "Storefront",
    });
    expect(activate).toHaveBeenCalledExactlyOnceWith("tab-blank");
    expect(openTab).not.toHaveBeenCalled();
    destroy();
  });

  it("opens without a page when the requested one could leave the preview", () => {
    const { navigator, openTab, destroy } = setup();

    expect(
      navigator.open({ previewId: STOREFRONT.id, path: "//evil.example", source: "card" }),
    ).toBe(true);
    expect(openTab).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ path: null }));
    destroy();
  });

  it("reports nothing opened when the panel has no room for another tab", () => {
    const { navigator, openTab, destroy } = setup();

    openTab.mockReturnValueOnce(false);

    expect(navigator.open({ previewId: STOREFRONT.id, source: "card" })).toBe(false);
    expect(analytics.capture).not.toHaveBeenCalled();
    destroy();
  });

  it("refuses a preview it cannot see and anything inside the desktop app", () => {
    const { navigator, openTab, destroy } = setup();

    expect(navigator.canOpen("preview-unknown")).toBe(false);
    expect(navigator.open({ previewId: "preview-unknown", source: "card" })).toBe(false);

    desktop.app = true;
    const inApp = setup();

    expect(inApp.navigator.available).toBe(false);
    expect(inApp.navigator.open({ previewId: STOREFRONT.id, source: "card" })).toBe(false);
    expect(openTab).not.toHaveBeenCalled();
    expect(inApp.openTab).not.toHaveBeenCalled();
    destroy();
    inApp.destroy();
  });
});
