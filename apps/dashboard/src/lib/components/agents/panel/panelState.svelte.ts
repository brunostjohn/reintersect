import type { ConversationType } from "@reintersect/database/browser";
import type { AgentActivitySource, AgentActivitySurface } from "$lib/analytics/types";
import type { ReorderIntent } from "$lib/dnd/sortable";
import type { MenuPanelTabKind } from "./tabKinds.ts";
import type {
  ActivityFocus,
  ActivityOpenRequest,
  CommandTerminalRequest,
  OpenTabRequest,
  PanelMoveDirection,
  PanelTabRow,
  PanelTabsState,
  SubagentTabRequest,
} from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { getAgentConversationOpenQueries, mutators } from "@reintersect/zero";
import { PANEL_TAB_LIMIT, PANEL_TAB_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { SvelteSet } from "svelte/reactivity";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { embeddedPreviewsSupported } from "$lib/components/agents/panel/browser/embeddedPreviews";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { moveIntent } from "$lib/dnd/sortable";
import { useConversationPanelPreferences } from "$lib/preferences/conversationPanel.svelte";
import { commandTerminalTitle } from "./commandTerminal";
import { planTabOpen } from "./panelTabOpening";
import {
  isPanelTabKind,
  MENU_PANEL_TAB_KIND_LIST,
  MENU_PANEL_TAB_KINDS,
  panelTabKindAvailable,
} from "./tabKinds.ts";
import { subagentTabTitle } from "./tabTitles";

export interface ConversationPanelStateOptions {
  readonly conversationId: () => string | undefined;
  readonly conversationType: () => ConversationType;
  readonly activityEnabled: () => boolean;
  readonly canWrite: () => boolean;
  readonly isPhone?: () => boolean;
  readonly onReviewOpened?: () => void;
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
  readonly #capabilities = $derived.by(() => ({
    ...AGENT_CAPABILITIES[this.#options.conversationType()],
    activity: this.#options.activityEnabled(),
    browser: embeddedPreviewsSupported(),
  }));
  readonly #tabs = $derived.by(
    () =>
      this.#query.current?.filter(
        (row): row is PanelTabRow =>
          isPanelTabKind(row.kind) && panelTabKindAvailable(row.kind, this.#capabilities),
      ) ?? NO_TABS,
  );
  readonly #menuKinds = $derived.by(() =>
    MENU_PANEL_TAB_KIND_LIST.filter(({ kind }) => panelTabKindAvailable(kind, this.#capabilities)),
  );
  readonly #tabsState = $derived.by((): PanelTabsState => {
    if (this.#query.error !== undefined) return "error";
    if (this.#query.details === undefined || this.#query.loading) return "loading";

    return "ready";
  });
  #drawerOpen = $state(false);
  #focusSignal = $state(0);
  #focusTabId: string | undefined;
  #activityFocus = $state<ActivityFocus>();
  readonly #reportedBusyTabIds = new SvelteSet<string>();
  readonly #lastUsed = new Map<string, number>();
  #useCount = 0;
  readonly #isPhone = $derived.by(() => this.#options.isPhone?.() ?? false);
  readonly #activeTabId = $derived.by(() => {
    const conversationId = this.#options.conversationId();
    const stored =
      conversationId === undefined ? undefined : this.#prefs.activeTabFor(conversationId);

    return this.#tabs.find(({ id }) => id === stored)?.id ?? this.#tabs[0]?.id;
  });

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

  get menuKinds() {
    return this.#menuKinds;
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

  get conversationType() {
    return this.#options.conversationType();
  }

  get focusSignal() {
    return this.#focusSignal;
  }

  get activityFocus() {
    return this.#activityFocus;
  }

  canAdd = (kind: MenuPanelTabKind) => {
    const definition = MENU_PANEL_TAB_KINDS[kind];

    if (!definition.allowsMany && this.#tabs.some((tab) => tab.kind === kind)) return true;

    return (
      (!definition.requiresWrite || this.#options.canWrite()) && this.#tabs.length < PANEL_TAB_LIMIT
    );
  };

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
    this.#requestFocusFor(this.#activeTabId);
  };

  claimFocus = (tabId: string) => {
    if (this.#focusTabId !== tabId) return false;

    this.#focusTabId = undefined;

    return true;
  };

  consumeActivityFocus = (nonce: number) => {
    if (this.#activityFocus?.nonce === nonce) this.#activityFocus = undefined;
  };

  retry = () => {
    this.#query.refetch();
  };

  activate = (id: string) => {
    const conversationId = this.#options.conversationId();

    this.#useCount += 1;
    this.#lastUsed.set(id, this.#useCount);

    if (conversationId !== undefined) this.#prefs.setActiveTab(conversationId, id);
    if (this.#tabs.some((tab) => tab.id === id && tab.kind === "review")) {
      this.#options.onReviewOpened?.();
    }
  };

  addTab = (kind: MenuPanelTabKind) => {
    if (kind === "activity") {
      this.openActivity({ source: "menu" });
      return;
    }

    if (kind === "review") {
      this.openReview();
      return;
    }

    if (kind === "browser") {
      this.openTab({ kind, targetId: null, path: null, title: MENU_PANEL_TAB_KINDS[kind].label });
      return;
    }

    const conversationId = this.#options.conversationId();
    const definition = MENU_PANEL_TAB_KINDS[kind];

    if (conversationId === undefined || !this.canAdd(kind)) return;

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
    this.#reveal(id);
  };

  openActivity = ({ source, taskId }: ActivityOpenRequest) => {
    const opened = this.openTab({
      kind: "activity",
      title: MENU_PANEL_TAB_KINDS.activity.defaultTitle(1),
    });

    if (!opened) return;

    this.#activityFocus = taskId === undefined ? undefined : { taskId, nonce: this.#focusSignal };
    this.#captureOpened("activity", source);
  };

  openReview = () => {
    const conversationId = this.#options.conversationId();

    if (conversationId === undefined || !this.canAdd("review")) return;

    const opened = this.openTab({
      kind: "review",
      title: MENU_PANEL_TAB_KINDS.review.defaultTitle(1),
    });

    if (!opened) return;

    this.#options.onReviewOpened?.();
    analytics.capture("agent_review_opened", {
      conversation_id: conversationId,
      agent_kind: this.#options.conversationType(),
    });
  };

  openSubagent = ({ taskId, description, source }: SubagentTabRequest) => {
    const opened = this.openTab({
      kind: "subagent",
      targetId: taskId,
      title: subagentTabTitle(description),
    });

    if (opened) this.#captureOpened("subagent", source);
  };

  openCommandTerminal = ({ commandId, command }: CommandTerminalRequest) => {
    this.openTab({
      kind: "commandTerminal",
      targetId: commandId,
      title: commandTerminalTitle(command),
    });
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

  openTab = (request: OpenTabRequest) => {
    const conversationId = this.#options.conversationId();
    const id = createId();

    if (conversationId === undefined) return false;
    if (!panelTabKindAvailable(request.kind, this.#capabilities)) return false;

    const plan = planTabOpen({
      tabs: this.#tabs,
      kind: request.kind,
      targetId: "targetId" in request ? request.targetId : null,
      id,
      lastUsed: this.#lastUsed,
    });

    if (plan.type === "reveal") {
      this.#reveal(plan.id);
      return true;
    }

    if (plan.type === "full") {
      toast(m.agents_panel_tab_limit_reached({ limit: PANEL_TAB_LIMIT }));
      return false;
    }

    if (plan.replaced !== undefined) void this.#remove.mutate({ id: plan.replaced.id });

    void this.#add.mutate({ ...request, id, conversationId, position: plan.position });

    if (plan.move !== undefined) this.reorder(plan.move);

    this.#reveal(id);

    return true;
  };

  #captureOpened(surface: AgentActivitySurface, source: AgentActivitySource) {
    const conversationId = this.#options.conversationId();

    if (conversationId === undefined) return;

    analytics.capture("agent_activity_opened", {
      conversation_id: conversationId,
      agent_kind: this.#options.conversationType(),
      activity_surface: surface,
      source,
    });
  }

  #requestFocusFor(tabId: string | undefined) {
    this.#focusTabId = tabId;
    this.#focusSignal += 1;
  }

  #reveal(id: string) {
    this.activate(id);
    this.setOpen(true);
    this.#requestFocusFor(id);
  }
}
