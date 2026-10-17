import { SvelteSet } from "svelte/reactivity";
import { useConversationPanelPreferences } from "$lib/preferences/conversationPanel.svelte";

export interface PanelViewStateOptions {
  readonly conversationId: () => string | undefined;
  readonly isPhone?: () => boolean;
}

export class PanelViewState {
  readonly #options: PanelViewStateOptions;
  readonly #prefs = useConversationPanelPreferences();
  readonly #isPhone = $derived.by(() => this.#options.isPhone?.() ?? false);
  readonly #reportedBusyTabIds = new SvelteSet<string>();
  #drawerOpen = $state(false);
  #focusSignal = $state(0);
  #focusTabId: string | undefined;

  constructor(options: PanelViewStateOptions) {
    this.#options = options;
  }

  get open() {
    return this.#isPhone ? this.#drawerOpen : this.sidePanelOpen;
  }

  set open(open: boolean) {
    this.setOpen(open);
  }

  get sidePanelOpen() {
    const conversationId = this.#options.conversationId();

    return conversationId !== undefined && this.#prefs.isOpen(conversationId);
  }

  get size() {
    return this.#prefs.size;
  }

  get focusSignal() {
    return this.#focusSignal;
  }

  isTabBusy = (tabId: string) => this.#reportedBusyTabIds.has(tabId);

  setTabBusy = (tabId: string, busy: boolean) => {
    if (busy) this.#reportedBusyTabIds.add(tabId);
    else this.#reportedBusyTabIds.delete(tabId);
  };

  setOpen = (open: boolean) => {
    if (this.#isPhone) {
      this.#drawerOpen = open;
      return;
    }

    const conversationId = this.#options.conversationId();

    if (conversationId !== undefined) this.#prefs.setOpen(conversationId, open);
  };

  rememberLayout = (layout: number[]) => {
    const [, size] = layout;

    if (size !== undefined && size > 0) this.#prefs.setSize(size);
  };

  requestFocusFor = (tabId: string | undefined) => {
    this.#focusTabId = tabId;
    this.#focusSignal += 1;
  };

  claimFocus = (tabId: string) => {
    if (this.#focusTabId !== tabId) return false;

    this.#focusTabId = undefined;

    return true;
  };
}
