import type { ConversationPanelState } from "$lib/components/agents/panel/panelState.svelte";
import type { ConversationApps } from "./conversationApps.svelte";
import type { AppTabOpener, AppTabOpenRequest } from "./types.ts";
import { getContext, setContext, untrack } from "svelte";
import { useConversationPanelPreferences } from "$lib/preferences/conversationPanel.svelte";

export interface AppTabNavigatorOptions {
  readonly panel: Pick<ConversationPanelState, "openApp" | "canAdd" | "tabsState">;
  readonly apps: Pick<ConversationApps, "availability" | "firstPreview" | "has" | "select">;
  readonly conversationId: () => string | undefined;
  readonly lastAssistantMessageId: () => string | undefined;
  readonly isPhone: () => boolean;
}

const APP_TAB_NAVIGATOR_KEY = Symbol("agent-app-tab-navigator");

export class AppTabNavigator implements AppTabOpener {
  readonly #options: AppTabNavigatorOptions;
  readonly #prefs = useConversationPanelPreferences();
  readonly #autoOpenFor = $derived.by(() => {
    const { apps, panel } = this.#options;
    const conversationId = this.#options.conversationId();
    const first = apps.firstPreview;

    if (conversationId === undefined || first === undefined) return;
    if (apps.availability !== "available" || panel.tabsState !== "ready") return;
    if (first.assistantMessageId !== this.#options.lastAssistantMessageId()) return;
    if (this.#options.isPhone() || this.#prefs.appTabOpenedFor(conversationId)) return;

    return conversationId;
  });

  constructor(options: AppTabNavigatorOptions) {
    this.#options = options;

    $effect(() => {
      const conversationId = this.#autoOpenFor;

      if (conversationId === undefined) return;

      untrack(() => {
        this.#prefs.markAppTabOpened(conversationId);

        if (options.panel.canAdd("app")) options.panel.openApp("agent");
      });
    });
  }

  canOpen = (appId: string) =>
    this.#options.apps.availability === "available" && this.#options.apps.has(appId);

  open = ({ appId, source }: AppTabOpenRequest) => {
    const conversationId = this.#options.conversationId();

    if (appId !== undefined && !this.canOpen(appId)) return false;
    if (appId !== undefined) this.#options.apps.select(appId);
    if (conversationId !== undefined) this.#prefs.markAppTabOpened(conversationId);

    return this.#options.panel.openApp(source);
  };
}

export const provideAppTabNavigator = (navigator: AppTabOpener) =>
  setContext(APP_TAB_NAVIGATOR_KEY, navigator);

export const useAppTabNavigator = () => getContext<AppTabOpener | undefined>(APP_TAB_NAVIGATOR_KEY);
