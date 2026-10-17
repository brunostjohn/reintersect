import { describe, expect, it } from "vitest";
import {
  APP_TAB_CONVERSATION_MEMORY,
  CONVERSATION_PANEL_STORAGE_PREFIX,
  conversationPanelStorageKey,
  PANEL_CONVERSATION_MEMORY,
  PANEL_DEFAULT_PERCENT,
  PANEL_MAX_PERCENT,
  PANEL_MIN_PERCENT,
  useConversationPanelPreferences,
} from "$lib/preferences/conversationPanel.svelte";

const storedFor = (userId: string) =>
  JSON.parse(localStorage.getItem(conversationPanelStorageKey(userId)) ?? "null");

describe("conversationPanelStorageKey", () => {
  it("scopes the key to the user so a shared browser keeps layouts apart", () => {
    expect(conversationPanelStorageKey("user_abc")).toBe(
      `${CONVERSATION_PANEL_STORAGE_PREFIX}::user_abc`,
    );
  });
});

describe("useConversationPanelPreferences", () => {
  it("hands every caller the same store with every panel closed at the default width", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_defaults");

    expect(store).toBe(useConversationPanelPreferences());
    expect(store.isOpen("conversation_a")).toBe(false);
    expect(store.size).toBe(PANEL_DEFAULT_PERCENT);
    expect(store.activeTabFor("conversation_a")).toBeUndefined();
  });

  it("persists open state, width and active tab for the bound user only", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_abc");
    store.setOpen("conversation_a", true);
    store.setSize(45);
    store.setActiveTab("conversation_a", "tab_1");

    expect(store.isOpen("conversation_a")).toBe(true);
    expect(store.size).toBe(45);
    expect(store.activeTabFor("conversation_a")).toBe("tab_1");
    expect(storedFor("user_abc")).toEqual({
      openConversationIds: ["conversation_a"],
      size: 45,
      activeTabs: { conversation_a: "tab_1" },
    });

    store.bindUser("user_xyz");

    expect(store.isOpen("conversation_a")).toBe(false);
    expect(store.size).toBe(PANEL_DEFAULT_PERCENT);
    expect(store.activeTabFor("conversation_a")).toBeUndefined();
  });

  it("keeps the open flag per conversation", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_per_conversation");
    store.setOpen("conversation_a", true);

    expect(store.isOpen("conversation_a")).toBe(true);
    expect(store.isOpen("conversation_b")).toBe(false);

    store.setOpen("conversation_b", true);
    store.setOpen("conversation_a", false);

    expect(store.isOpen("conversation_a")).toBe(false);
    expect(store.isOpen("conversation_b")).toBe(true);
    expect(storedFor("user_per_conversation").openConversationIds).toEqual(["conversation_b"]);
  });

  it("clamps the width between the panel bounds", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_clamp");
    store.setSize(90);

    expect(store.size).toBe(PANEL_MAX_PERCENT);

    store.setSize(3);

    expect(store.size).toBe(PANEL_MIN_PERCENT);
  });

  it("clamps a stored width that drifted outside the bounds", () => {
    localStorage.setItem(
      conversationPanelStorageKey("user_drift"),
      JSON.stringify({ openConversationIds: [], size: 95, activeTabs: {} }),
    );

    const store = useConversationPanelPreferences();

    store.bindUser("user_drift");

    expect(store.size).toBe(PANEL_MAX_PERCENT);
  });

  it("remembers only the most recently opened conversations", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_prune_open");

    for (const index of Array.from({ length: PANEL_CONVERSATION_MEMORY + 5 }, (_, i) => i)) {
      store.setOpen(`conversation_${index}`, true);
    }

    expect(storedFor("user_prune_open").openConversationIds).toHaveLength(
      PANEL_CONVERSATION_MEMORY,
    );
    expect(store.isOpen("conversation_0")).toBe(false);
    expect(store.isOpen(`conversation_${PANEL_CONVERSATION_MEMORY + 4}`)).toBe(true);
  });

  it("remembers only the most recent active tabs", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_prune");

    for (const index of Array.from({ length: PANEL_CONVERSATION_MEMORY + 5 }, (_, i) => i)) {
      store.setActiveTab(`conversation_${index}`, `tab_${index}`);
    }

    const remembered = Object.keys(storedFor("user_prune").activeTabs);

    expect(remembered).toHaveLength(PANEL_CONVERSATION_MEMORY);
    expect(store.activeTabFor("conversation_0")).toBeUndefined();
    expect(store.activeTabFor(`conversation_${PANEL_CONVERSATION_MEMORY + 4}`)).toBe(
      `tab_${PANEL_CONVERSATION_MEMORY + 4}`,
    );
  });

  it("moves a revisited conversation to the most recent end", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_recent");
    store.setActiveTab("conversation_a", "tab_1");
    store.setActiveTab("conversation_b", "tab_2");
    store.setActiveTab("conversation_a", "tab_3");

    expect(Object.keys(storedFor("user_recent").activeTabs)).toEqual([
      "conversation_b",
      "conversation_a",
    ]);
  });

  it("remembers which conversations already opened their App tab, keeping older stores readable", () => {
    localStorage.setItem(
      conversationPanelStorageKey("user_app_tab"),
      JSON.stringify({ openConversationIds: ["conversation_a"], size: 40, activeTabs: {} }),
    );

    const store = useConversationPanelPreferences();

    store.bindUser("user_app_tab");

    expect(store.isOpen("conversation_a")).toBe(true);
    expect(store.appTabOpenedFor("conversation_a")).toBe(false);

    store.markAppTabOpened("conversation_a");
    store.markAppTabOpened("conversation_a");

    expect(store.appTabOpenedFor("conversation_a")).toBe(true);
    expect(store.appTabOpenedFor("conversation_b")).toBe(false);
    expect(storedFor("user_app_tab").appTabConversationIds).toEqual(["conversation_a"]);
  });

  it("forgets the oldest App tab marks past the memory", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_app_tab_prune");

    for (const index of Array.from({ length: APP_TAB_CONVERSATION_MEMORY + 2 }, (_, i) => i)) {
      store.markAppTabOpened(`conversation_${index}`);
    }

    expect(storedFor("user_app_tab_prune").appTabConversationIds).toHaveLength(
      APP_TAB_CONVERSATION_MEMORY,
    );
    expect(store.appTabOpenedFor("conversation_0")).toBe(false);
    expect(store.appTabOpenedFor(`conversation_${APP_TAB_CONVERSATION_MEMORY + 1}`)).toBe(true);
  });

  it("ignores stored values that do not match the schema", () => {
    localStorage.setItem(
      conversationPanelStorageKey("user_broken"),
      JSON.stringify({ open: true, size: 40, activeTabs: {} }),
    );

    const store = useConversationPanelPreferences();

    store.bindUser("user_broken");

    expect(store.isOpen("conversation_a")).toBe(false);
    expect(store.size).toBe(PANEL_DEFAULT_PERCENT);
  });
});
