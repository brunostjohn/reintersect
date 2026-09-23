import { describe, expect, it } from "vitest";
import {
  CONVERSATION_PANEL_STORAGE_PREFIX,
  conversationPanelStorageKey,
  PANEL_ACTIVE_TAB_MEMORY,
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
  it("hands every caller the same store with the panel closed at the default width", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_defaults");

    expect(store).toBe(useConversationPanelPreferences());
    expect(store.open).toBe(false);
    expect(store.size).toBe(PANEL_DEFAULT_PERCENT);
    expect(store.activeTabFor("conversation_a")).toBeUndefined();
  });

  it("persists open state, width and active tab for the bound user only", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_abc");
    store.setOpen(true);
    store.setSize(45);
    store.setActiveTab("conversation_a", "tab_1");

    expect(store.open).toBe(true);
    expect(store.size).toBe(45);
    expect(store.activeTabFor("conversation_a")).toBe("tab_1");
    expect(storedFor("user_abc")).toEqual({
      open: true,
      size: 45,
      activeTabs: { conversation_a: "tab_1" },
    });

    store.bindUser("user_xyz");

    expect(store.open).toBe(false);
    expect(store.size).toBe(PANEL_DEFAULT_PERCENT);
    expect(store.activeTabFor("conversation_a")).toBeUndefined();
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
      JSON.stringify({ open: true, size: 95, activeTabs: {} }),
    );

    const store = useConversationPanelPreferences();

    store.bindUser("user_drift");

    expect(store.size).toBe(PANEL_MAX_PERCENT);
  });

  it("remembers only the most recent conversations", () => {
    const store = useConversationPanelPreferences();

    store.bindUser("user_prune");

    for (const index of Array.from({ length: PANEL_ACTIVE_TAB_MEMORY + 5 }, (_, i) => i)) {
      store.setActiveTab(`conversation_${index}`, `tab_${index}`);
    }

    const remembered = Object.keys(storedFor("user_prune").activeTabs);

    expect(remembered).toHaveLength(PANEL_ACTIVE_TAB_MEMORY);
    expect(store.activeTabFor("conversation_0")).toBeUndefined();
    expect(store.activeTabFor(`conversation_${PANEL_ACTIVE_TAB_MEMORY + 4}`)).toBe(
      `tab_${PANEL_ACTIVE_TAB_MEMORY + 4}`,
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

  it("ignores stored values that do not match the schema", () => {
    localStorage.setItem(
      conversationPanelStorageKey("user_broken"),
      JSON.stringify({ open: "yes", size: 40, activeTabs: {} }),
    );

    const store = useConversationPanelPreferences();

    store.bindUser("user_broken");

    expect(store.open).toBe(false);
    expect(store.size).toBe(PANEL_DEFAULT_PERCENT);
  });
});
