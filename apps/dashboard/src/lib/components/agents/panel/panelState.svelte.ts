import type {
  AgentActivitySource,
  AgentActivitySurface,
  AgentPreviewSource,
} from "$lib/analytics/types";
import type { ReorderIntent } from "$lib/dnd/sortable";
import type { PanelTabCatalogOptions } from "./panelTabCatalog.svelte";
import type { PanelViewStateOptions } from "./panelViewState.svelte";
import type { MenuPanelTabKind } from "./tabKinds.ts";
import type {
  ActivityFocus,
  ActivityOpenRequest,
  CommandTerminalRequest,
  OpenTabRequest,
  PanelMoveDirection,
  PanelTabsState,
  SubagentTabRequest,
} from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { getAgentConversationOpenQueries, mutators } from "@reintersect/zero";
import { PANEL_TAB_LIMIT, PANEL_TAB_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { generateKeyBetween } from "jittered-fractional-indexing";
import { toast } from "svelte-sonner";
import { analytics } from "$lib/analytics";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { moveIntent } from "$lib/dnd/sortable";
import { useConversationPanelPreferences } from "$lib/preferences/conversationPanel.svelte";
import { commandTerminalTitle } from "./commandTerminal";
import { PanelTabCatalog } from "./panelTabCatalog.svelte";
import { planTabOpen } from "./panelTabOpening";
import { PanelViewState } from "./panelViewState.svelte";
import { MENU_PANEL_TAB_KINDS } from "./tabKinds.ts";
import { subagentTabTitle } from "./tabTitles";

export interface ConversationPanelStateOptions
  extends PanelViewStateOptions,
    PanelTabCatalogOptions {
  readonly canWrite: () => boolean;
  readonly onReviewOpened?: () => void;
}

const toDropPosition = (direction: PanelMoveDirection) =>
  direction === "left" ? ("before" as const) : ("after" as const);

export class ConversationPanelState extends PanelViewState {
  readonly #options: ConversationPanelStateOptions;
  readonly #prefs = useConversationPanelPreferences();
  readonly #catalog;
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
  readonly #tabs = $derived.by(() => this.#catalog.restoredTabs(this.#query.current));
  readonly #tabsState = $derived.by((): PanelTabsState => {
    if (this.#query.error !== undefined) return "error";
    if (this.#query.details === undefined || this.#query.loading) return "loading";

    return "ready";
  });
  #activityFocus = $state<ActivityFocus>();
  readonly #lastUsed = new Map<string, number>();
  #useCount = 0;
  readonly #activeTabId = $derived.by(() => {
    const conversationId = this.#options.conversationId();
    const stored =
      conversationId === undefined ? undefined : this.#prefs.activeTabFor(conversationId);

    return this.#tabs.find(({ id }) => id === stored)?.id ?? this.#tabs[0]?.id;
  });

  constructor(options: ConversationPanelStateOptions) {
    super(options);
    this.#options = options;
    this.#catalog = new PanelTabCatalog(options);
    this.#query = useZeroQuery(() => {
      const id = options.conversationId();

      return id === undefined
        ? undefined
        : getAgentConversationOpenQueries({ conversationId: id }).panelTabs;
    });
  }

  get tabs() {
    return this.#tabs;
  }

  get menuKinds() {
    return this.#catalog.menuKinds;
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

  toggle = () => {
    this.setOpen(!this.open);

    if (this.open) this.requestFocus();
  };

  requestFocus = () => {
    this.requestFocusFor(this.#activeTabId);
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

    if (kind === "app") {
      this.openApp("menu");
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

    this.#activityFocus = taskId === undefined ? undefined : { taskId, nonce: this.focusSignal };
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

  openApp = (source: AgentPreviewSource) => {
    const conversationId = this.#options.conversationId();
    const opened = this.openTab({ kind: "app", title: MENU_PANEL_TAB_KINDS.app.defaultTitle(1) });

    if (!opened || conversationId === undefined) return opened;

    analytics.capture("agent_preview_tab_opened", {
      conversation_id: conversationId,
      agent_kind: this.#options.conversationType(),
      tab_kind: "app",
      source,
    });

    return opened;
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
    if (!this.#catalog.offers(request.kind)) return false;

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

  #reveal(id: string) {
    this.activate(id);
    this.setOpen(true);
    this.requestFocusFor(id);
  }
}
