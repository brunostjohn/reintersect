import type { ConversationType } from "@reintersect/database/browser";
import type { QueryResultDetails } from "@reintersect/database/zero";
import type {
  ActivityFocus,
  ActivitySource,
  ActivitySurface,
  ConversationPanel,
  OpenTabRequest,
  PanelTabRow,
  PanelTabsState,
} from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { PANEL_TAB_LIMIT, PANEL_TAB_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { useRef, useState } from "react";
import { useAgentHarnessesFlag } from "@/hooks/agents/useAgentHarnessesFlag";
import { captureMobileEvent } from "@/lib/analytics";
import { showToast } from "@/lib/toast";
import { MENU_PANEL_TAB_KINDS, panelTabKind } from "./panelTabKinds";
import { moveIntent, planTabOpen, subagentTabTitle } from "./panelTabs";
import { useConversationActivity } from "./useConversationActivity";
import { usePanelTabMutations } from "./usePanelTabMutations";

export interface ConversationPanelOptions {
  readonly conversationId: string;
  readonly conversationType: ConversationType | undefined;
  readonly canWrite: boolean;
  readonly turnLive: boolean;
}

const NO_TABS: ReadonlyArray<PanelTabRow> = [];

const NO_BUSY_TABS: ReadonlySet<string> = new Set();

const ACTIVE_TABS = new Map<string, string>();

const tabsStateOf = (details: QueryResultDetails["type"], count: number): PanelTabsState => {
  if (details === "error") return "error";
  if (details === "complete" || count > 0) return "ready";

  return "loading";
};

export const useConversationPanel = ({
  conversationId,
  conversationType,
  canWrite,
  turnLive,
}: ConversationPanelOptions): ConversationPanel => {
  const harnesses = useAgentHarnessesFlag();
  const type = conversationType ?? "reintersect";
  const capabilities = {
    ...AGENT_CAPABILITIES[type],
    activity: AGENT_CAPABILITIES[type].activity && (harnesses || type !== "reintersect"),
  };
  const kindAvailable = (kind: string) => {
    const definition = panelTabKind(kind);

    return (
      definition !== undefined &&
      (definition.capability === undefined || capabilities[definition.capability])
    );
  };
  const menuKinds = MENU_PANEL_TAB_KINDS.filter(({ kind }) => kindAvailable(kind));
  const enabled = conversationType !== undefined && conversationId !== "" && menuKinds.length > 0;
  const activity = useConversationActivity({
    conversationId,
    turnLive,
    enabled: enabled && capabilities.activity,
  });
  const mutations = usePanelTabMutations();
  const [rows, details] = useQuery(
    enabled ? queries.panelTabs.forConversation({ conversationId }) : undefined,
  );
  const [open, setOpen] = useState(false);
  const [storedActiveId, setStoredActiveId] = useState(() => ACTIVE_TABS.get(conversationId));
  const [activityFocus, setActivityFocus] = useState<ActivityFocus>();
  const [busyTabs, setBusyTabs] = useState(NO_BUSY_TABS);
  const usage = useRef({ count: 0, lastUsed: new Map<string, number>(), nonce: 0 });
  const allTabs = rows ?? NO_TABS;
  const tabs = allTabs.filter((tab) => kindAvailable(tab.kind));
  const activeTabId = tabs.find(({ id }) => id === storedActiveId)?.id ?? tabs[0]?.id;

  const activate = (id: string) => {
    usage.current.count += 1;
    usage.current.lastUsed.set(id, usage.current.count);
    ACTIVE_TABS.set(conversationId, id);
    setStoredActiveId(id);
  };

  const reveal = (id: string) => {
    activate(id);
    setOpen(true);
  };

  const captureOpened = (surface: ActivitySurface, source: ActivitySource) =>
    captureMobileEvent("agent_activity_opened", {
      conversation_id: conversationId,
      agent_kind: type,
      activity_surface: surface,
      source,
    });

  const openTab = (request: OpenTabRequest) => {
    if (!(enabled && kindAvailable(request.kind))) return false;

    const plan = planTabOpen({
      tabs: allTabs,
      kind: request.kind,
      targetId: "targetId" in request ? request.targetId : null,
      lastUsed: usage.current.lastUsed,
    });

    if (plan.type === "reveal") {
      reveal(plan.id);
      return true;
    }

    if (plan.type === "full") {
      showToast({
        title: m.agents_panel_tab_limit_reached({ limit: PANEL_TAB_LIMIT }),
        kind: "error",
      });
      return false;
    }

    const id = createId();

    if (plan.replaced !== undefined) mutations.remove(plan.replaced.id);

    mutations.add({ ...request, id, conversationId, position: plan.position });
    reveal(id);

    return true;
  };

  const closeTab = (id: string) => {
    const index = tabs.findIndex((tab) => tab.id === id);
    const neighbour = tabs[index + 1] ?? tabs[index - 1];

    if (index === -1) return;
    if (id === activeTabId && neighbour !== undefined) activate(neighbour.id);

    mutations.remove(id);
  };

  return {
    conversationId,
    conversationType: type,
    canWrite,
    enabled,
    activity,
    menuKinds,
    open,
    tabs,
    tabsState: tabsStateOf(details.type, allTabs.length),
    activeTabId,
    activityFocus,
    setOpen,
    retry: () => {
      if (details.type === "error") details.retry();
    },
    activate,
    canAdd: (kind) => {
      const menu = menuKinds.find((candidate) => candidate.kind === kind)?.menu;

      if (menu === undefined) return false;
      if (!menu.allowsMany && tabs.some((tab) => tab.kind === kind)) return true;

      return (!menu.requiresWrite || canWrite) && allTabs.length < PANEL_TAB_LIMIT;
    },
    openTab,
    openActivity: (source, taskId) => {
      if (!openTab({ kind: "activity", title: m.agents_panel_activity_label() })) return;

      usage.current.nonce += 1;
      setActivityFocus(taskId === undefined ? undefined : { taskId, nonce: usage.current.nonce });
      captureOpened("activity", source);
    },
    openSubagent: (taskId, source) => {
      const description = activity.byId(taskId)?.description ?? "";

      if (openTab({ kind: "subagent", targetId: taskId, title: subagentTabTitle(description) })) {
        captureOpened("subagent", source);
      }
    },
    consumeActivityFocus: (nonce) =>
      setActivityFocus((current) => (current?.nonce === nonce ? undefined : current)),
    renameTab: (id, title) => {
      const next = title.trim().slice(0, PANEL_TAB_TITLE_MAX_LENGTH);

      if (next.length > 0) mutations.rename(id, next);
    },
    closeTab,
    closeOthers: (id) => {
      activate(id);

      for (const tab of tabs.filter((candidate) => candidate.id !== id)) mutations.remove(tab.id);
    },
    canMove: (id, direction) => moveIntent({ tabs, id, direction }) !== null,
    move: (id, direction) => {
      const intent = moveIntent({ tabs, id, direction });

      if (intent !== null) mutations.reorder(intent);
    },
    isTabBusy: (id) => busyTabs.has(id),
    setTabBusy: (id, busy) =>
      setBusyTabs((current) => {
        if (current.has(id) === busy) return current;

        const next = new Set(current);

        if (busy) next.add(id);
        else next.delete(id);

        return next;
      }),
  };
};
