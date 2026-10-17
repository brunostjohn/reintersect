import { Schema } from "effect";
import { PersistedState } from "runed";
import {
  type ConversationPanelPreferences,
  ConversationPanelPreferencesSchema,
} from "$lib/preferences/types";

export const CONVERSATION_PANEL_STORAGE_PREFIX = "reintersect::preferences::conversation-panel";

export const PANEL_DEFAULT_PERCENT = 38;

export const PANEL_MIN_PERCENT = 24;

export const PANEL_MAX_PERCENT = 60;

export const PANEL_CONVERSATION_MEMORY = 50;

export const APP_TAB_CONVERSATION_MEMORY = 200;

export const conversationPanelStorageKey = (userId: string) =>
  `${CONVERSATION_PANEL_STORAGE_PREFIX}::${userId}`;

const DEFAULT_PREFERENCES: ConversationPanelPreferences = {
  openConversationIds: [],
  size: PANEL_DEFAULT_PERCENT,
  activeTabs: {},
};

const clampSize = (size: number) =>
  Number.isFinite(size)
    ? Math.min(PANEL_MAX_PERCENT, Math.max(PANEL_MIN_PERCENT, size))
    : PANEL_DEFAULT_PERCENT;

interface PreferenceCell {
  current: unknown;
}

class ConversationPanelStore {
  #userId: string | null = null;
  #stored = $state<PreferenceCell>({ current: DEFAULT_PREFERENCES });

  bindUser(userId: string) {
    if (this.#userId === userId) return;

    this.#userId = userId;
    this.#stored = new PersistedState<unknown>(
      conversationPanelStorageKey(userId),
      DEFAULT_PREFERENCES,
    );
  }

  #read(): ConversationPanelPreferences {
    const stored = this.#stored.current;

    return Schema.is(ConversationPanelPreferencesSchema)(stored) ? stored : DEFAULT_PREFERENCES;
  }

  #write(next: Partial<ConversationPanelPreferences>) {
    this.#stored.current = { ...this.#read(), ...next };
  }

  get size() {
    return clampSize(this.#read().size);
  }

  isOpen(conversationId: string) {
    return this.#read().openConversationIds.includes(conversationId);
  }

  activeTabFor(conversationId: string) {
    return this.#read().activeTabs[conversationId];
  }

  appTabOpenedFor(conversationId: string) {
    return this.#read().appTabConversationIds?.includes(conversationId) ?? false;
  }

  setOpen(conversationId: string, open: boolean) {
    const { openConversationIds } = this.#read();

    if (openConversationIds.includes(conversationId) === open) return;

    const others = openConversationIds.filter((id) => id !== conversationId);

    this.#write({
      openConversationIds: open
        ? [...others.slice(-(PANEL_CONVERSATION_MEMORY - 1)), conversationId]
        : others,
    });
  }

  setSize(size: number) {
    const next = clampSize(size);

    if (this.size !== next) this.#write({ size: next });
  }

  setActiveTab(conversationId: string, tabId: string) {
    const { activeTabs } = this.#read();

    if (activeTabs[conversationId] === tabId) return;

    const recent = Object.entries(activeTabs)
      .filter(([key]) => key !== conversationId)
      .slice(-(PANEL_CONVERSATION_MEMORY - 1));

    this.#write({ activeTabs: Object.fromEntries([...recent, [conversationId, tabId]]) });
  }

  markAppTabOpened(conversationId: string) {
    const opened = this.#read().appTabConversationIds ?? [];

    if (opened.includes(conversationId)) return;

    this.#write({
      appTabConversationIds: [...opened.slice(-(APP_TAB_CONVERSATION_MEMORY - 1)), conversationId],
    });
  }
}

const conversationPanelStore = new ConversationPanelStore();

export const useConversationPanelPreferences = () => conversationPanelStore;
