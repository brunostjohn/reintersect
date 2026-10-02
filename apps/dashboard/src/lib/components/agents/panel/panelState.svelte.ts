import type { ReorderIntent } from "$lib/dnd/sortable";
import type { PanelTabKind } from "./tabKinds.ts";
import type { PanelMoveDirection, PanelTabRow, PanelTabsState } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { getAgentConversationOpenQueries, mutators } from "@reintersect/zero";
import { PANEL_TAB_LIMIT, PANEL_TAB_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { SvelteSet } from "svelte/reactivity";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { moveIntent } from "$lib/dnd/sortable";
import { useConversationPanelPreferences } from "$lib/preferences/conversationPanel.svelte";
import { PANEL_TAB_KINDS } from "./tabKinds.ts";

export interface ConversationPanelStateOptions {
  readonly conversationId: () => string | undefined;
  readonly canWrite: () => boolean;
  readonly isPhone?: () => boolean;
}

const NO_TABS: ReadonlyArray<PanelTabRow> = [];

const toDropPosition = (direction: PanelMoveDirection) =>
  direction === "left" ? ("before" as const) : ("after" as const);

export class ConversationPanelState {
  readonly #options: ConversationPanelStateOptions;
  readonly #prefs = useConversationPanelPreferences();
  readonly #query;
  readonly #add = useZeroMutation(() => ({
    mutator: mutators.panelTab.add,
    errorMessage: m.agents_panel_open_tab_failed(),
  }));
  readonly #rename = useZeroMutation(() => ({
    mutator: mutators.panelTab.rename,
    errorMessage: m.agents_panel_rename_tab_failed(),
  }));
  readonly #remove = useZeroMutation(() => ({
    mutator: mutators.panelTab.remove,
    errorMessage: m.agents_panel_close_tab_failed(),
  }));
  readonly #reorder = useZeroMutation(() => ({
    mutator: mutators.panelTab.reorder,
    errorMessage: m.agents_panel_move_tab_failed(),
    key: (args: { id: string }) => args.id,
  }));
  readonly #tabs = $derived.by(() => this.#query.current ?? NO_TABS);
  readonly #tabsState = $derived.by((): PanelTabsState => {
    if (this.#query.error !== undefined) return "error";
    if (this.#query.details === undefined || this.#query.loading) return "loading";

    return "ready";
  });
  #drawerOpen = $state(false);
  #focusSignal = $state(0);
  readonly #reportedBusyTabIds = new SvelteSet<string>();
  readonly #isPhone = $derived.by(() => this.#options.isPhone?.() ?? false);
  readonly #activeTabId = $derived.by(() => {
    const conversationId = this.#options.conversationId();
    const stored =
      conversationId === undefined ? undefined : this.#prefs.activeTabFor(conversationId);

    return this.#tabs.find(({ id }) => id === stored)?.id ?? this.#tabs[0]?.id;
  });
  readonly #canAddTerminal = $derived.by(
    () => this.#options.canWrite() && this.#tabs.length < PANEL_TAB_LIMIT,
  );

  constructor(options: ConversationPanelStateOptions) {
    this.#options = options;
    this.#query = useZeroQuery(() => {
      const id = options.conversationId();

      return id === undefined
        ? undefined
        : getAgentConversationOpenQueries({ conversationId: id }).panelTabs;
    });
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

  get tabs() {
    return this.#tabs;
  }

  get tabsState() {
    return this.#tabsState;
  }

  get activeTabId() {
    return this.#activeTabId;
  }

  get canWrite() {
    return this.#options.canWrite();
  }

  get canAddTerminal() {
    return this.#canAddTerminal;
  }

  get focusSignal() {
    return this.#focusSignal;
  }

  isTabBusy = (tabId: string) => this.#reportedBusyTabIds.has(tabId);

  setTabBusy = (tabId: string, busy: boolean) => {
    if (busy) this.#reportedBusyTabIds.add(tabId);
    else this.#reportedBusyTabIds.delete(tabId);
  };

  toggle = () => {
    this.setOpen(!this.open);

    if (this.open) this.requestFocus();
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

  requestFocus = () => {
    this.#focusSignal += 1;
  };

  retry = () => {
    this.#query.refetch();
  };

  activate = (id: string) => {
    const conversationId = this.#options.conversationId();

    if (conversationId !== undefined) this.#prefs.setActiveTab(conversationId, id);
  };

  addTab = (kind: PanelTabKind) => {
    const conversationId = this.#options.conversationId();
    const definition = PANEL_TAB_KINDS[kind];

    if (conversationId === undefined || !this.#canAddTerminal) return;

    const titles = new Set(this.#tabs.map(({ title }) => title));
    const ordinal = Array.from({ length: PANEL_TAB_LIMIT + 1 }, (_, index) => index + 1).find(
      (candidate) => !titles.has(definition.defaultTitle(candidate)),
    );
    const id = createId();

    void this.#add.mutate({
      id,
      conversationId,
      kind,
      title: definition.defaultTitle(ordinal ?? this.#tabs.length + 1),
      position: generateKeyBetween(this.#tabs.at(-1)?.position ?? null, null),
    });
    this.activate(id);
    this.setOpen(true);
    this.requestFocus();
  };

  renameTab = (id: string, title: string) => {
    const next = title.trim().slice(0, PANEL_TAB_TITLE_MAX_LENGTH);

    if (next.length > 0) void this.#rename.mutate({ id, title: next });
  };

  closeTab = (id: string) => {
    const index = this.#tabs.findIndex((row) => row.id === id);
    const neighbour = this.#tabs[index + 1] ?? this.#tabs[index - 1];

    if (index === -1) return;
    if (id === this.#activeTabId && neighbour !== undefined) this.activate(neighbour.id);

    void this.#remove.mutate({ id });
  };

  closeOthers = (id: string) => {
    this.activate(id);

    for (const row of this.#tabs.filter((tab) => tab.id !== id)) {
      void this.#remove.mutate({ id: row.id });
    }
  };

  reorder = (intent: ReorderIntent) => {
    void this.#reorder.mutate(intent);
  };

  canMove = (id: string, direction: PanelMoveDirection) =>
    moveIntent({ items: this.#tabs, id, direction: toDropPosition(direction) }) !== null;

  move = (id: string, direction: PanelMoveDirection) => {
    const intent = moveIntent({ items: this.#tabs, id, direction: toDropPosition(direction) });

    if (intent !== null) this.reorder(intent);
  };
}
