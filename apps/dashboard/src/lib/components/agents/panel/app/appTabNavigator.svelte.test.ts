import type { AppTabAvailability, PanelTabsState } from "$lib/components/agents/panel/types";
import type { ConversationAppPreview } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { AppTabNavigator } from "./appTabNavigator.svelte";

const APP_ID = "app-standup-poll";
const BUILD_MESSAGE_ID = "message-build";
const EARLIER_MESSAGE_ID = "message-earlier";

const preview = (assistantMessageId: string): ConversationAppPreview => ({
  appId: APP_ID,
  assistantMessageId,
  createdAt: 0,
  stepIndex: 0,
  partIndex: 1,
});

interface SetupOptions {
  readonly conversationId?: string;
  readonly phone?: boolean;
  readonly firstPreview?: ConversationAppPreview;
  readonly tabsState?: PanelTabsState;
  readonly canAdd?: boolean;
}

const setup = ({
  conversationId = createId(),
  phone = false,
  firstPreview,
  tabsState = "ready",
  canAdd = true,
}: SetupOptions = {}) => {
  const state = $state<{
    firstPreview: ConversationAppPreview | undefined;
    availability: AppTabAvailability;
    lastAssistantMessageId: string;
    tabsState: PanelTabsState;
  }>({
    firstPreview,
    availability: firstPreview === undefined ? "absent" : "available",
    lastAssistantMessageId: BUILD_MESSAGE_ID,
    tabsState,
  });
  const panel = {
    openApp: vi.fn(() => true),
    canAdd: vi.fn(() => canAdd),
    get tabsState() {
      return state.tabsState;
    },
  };
  const apps = {
    get availability() {
      return state.availability;
    },
    get firstPreview() {
      return state.firstPreview;
    },
    has: (appId: string) => state.availability === "available" && appId === APP_ID,
    select: vi.fn<(appId: string) => void>(),
  };
  const navigators: AppTabNavigator[] = [];
  const destroy = $effect.root(() => {
    navigators.push(
      new AppTabNavigator({
        panel,
        apps,
        conversationId: () => conversationId,
        lastAssistantMessageId: () => state.lastAssistantMessageId,
        isPhone: () => phone,
      }),
    );
  });
  flushSync();

  const [navigator] = navigators;
  if (!navigator) throw new Error("navigator was not created");

  const land = (assistantMessageId: string) => {
    state.firstPreview = preview(assistantMessageId);
    state.availability = "available";
    flushSync();
  };

  return { navigator, panel, apps, state, land, destroy, conversationId };
};

describe("AppTabNavigator auto-open", () => {
  it("opens the App tab once when the conversation's first preview lands in the latest turn", () => {
    const { panel, state, land, destroy } = setup();

    expect(panel.openApp).not.toHaveBeenCalled();

    land(BUILD_MESSAGE_ID);

    expect(panel.openApp).toHaveBeenCalledExactlyOnceWith("agent");

    state.availability = "pending";
    flushSync();
    state.availability = "available";
    state.lastAssistantMessageId = "message-next";
    flushSync();
    state.lastAssistantMessageId = BUILD_MESSAGE_ID;
    flushSync();

    expect(panel.openApp).toHaveBeenCalledOnce();
    destroy();
  });

  it("doesn't reopen a closed App tab when the conversation is opened again", () => {
    const first = setup();

    first.land(BUILD_MESSAGE_ID);
    first.destroy();

    const reopened = setup({
      conversationId: first.conversationId,
      firstPreview: preview(BUILD_MESSAGE_ID),
    });

    expect(first.panel.openApp).toHaveBeenCalledOnce();
    expect(reopened.panel.openApp).not.toHaveBeenCalled();
    reopened.destroy();
  });

  it("leaves the panel alone when the first preview came from an earlier turn", () => {
    const { panel, land, destroy } = setup();

    land(EARLIER_MESSAGE_ID);

    expect(panel.openApp).not.toHaveBeenCalled();
    destroy();
  });

  it("never pops the drawer open on a phone, and still opens later on a bigger screen", () => {
    const phone = setup({ phone: true });

    phone.land(BUILD_MESSAGE_ID);

    expect(phone.panel.openApp).not.toHaveBeenCalled();
    phone.destroy();

    const desktop = setup({
      conversationId: phone.conversationId,
      firstPreview: preview(BUILD_MESSAGE_ID),
    });

    expect(desktop.panel.openApp).toHaveBeenCalledExactlyOnceWith("agent");
    desktop.destroy();
  });

  it("waits for the panel's tabs before opening", () => {
    const { panel, state, land, destroy } = setup({ tabsState: "loading" });

    land(BUILD_MESSAGE_ID);

    expect(panel.openApp).not.toHaveBeenCalled();

    state.tabsState = "ready";
    flushSync();

    expect(panel.openApp).toHaveBeenCalledExactlyOnceWith("agent");
    destroy();
  });

  it("skips the automatic open quietly when the panel is full", () => {
    const { panel, land, destroy } = setup({ canAdd: false });

    land(BUILD_MESSAGE_ID);

    expect(panel.openApp).not.toHaveBeenCalled();
    destroy();
  });
});

describe("AppTabNavigator.open", () => {
  it("selects the card's app and opens the App tab", () => {
    const { navigator, panel, apps, destroy } = setup({
      firstPreview: preview(EARLIER_MESSAGE_ID),
    });

    expect(navigator.canOpen(APP_ID)).toBe(true);
    expect(navigator.open({ appId: APP_ID, source: "card" })).toBe(true);
    expect(apps.select).toHaveBeenCalledExactlyOnceWith(APP_ID);
    expect(panel.openApp).toHaveBeenCalledExactlyOnceWith("card");
    destroy();
  });

  it("refuses an app the conversation didn't build so the card stays a link", () => {
    const { navigator, panel, apps, destroy } = setup({
      firstPreview: preview(EARLIER_MESSAGE_ID),
    });

    expect(navigator.canOpen("app-someone-else")).toBe(false);
    expect(navigator.open({ appId: "app-someone-else", source: "card" })).toBe(false);
    expect(apps.select).not.toHaveBeenCalled();
    expect(panel.openApp).not.toHaveBeenCalled();
    destroy();
  });
});
