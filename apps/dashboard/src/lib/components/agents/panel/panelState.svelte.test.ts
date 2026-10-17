import type { ConversationType } from "@reintersect/database/browser";
import type { AppTabState, PanelTabRow } from "./types.ts";
import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
import { PANEL_TAB_LIMIT } from "@reintersect/zero/mutations";
import { flushSync } from "svelte";
import { toast } from "svelte-sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "$lib/analytics";
import { useConversationPanelPreferences } from "$lib/preferences/conversationPanel.svelte";
import { ConversationPanelState } from "./panelState.svelte";

const zero = vi.hoisted(() => ({
  rows: [] as PanelTabRow[],
  mutate: vi.fn(),
}));

const desktop = vi.hoisted(() => ({ app: false }));

vi.mock("$lib/hooks/useIsDesktop.svelte", () => ({
  useIsDesktop: () => ({
    get current() {
      return desktop.app;
    },
  }),
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({
    get current() {
      return zero.rows;
    },
    error: undefined,
    details: { type: "complete" },
    loading: false,
    refetch: vi.fn(),
  }),
  useZeroMutation: () => ({ mutate: zero.mutate }),
}));

vi.mock("svelte-sonner", () => ({ toast: vi.fn() }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const CONVERSATION_ID = "conversation-panel-state";

const tabRow = (id: string, overrides: Partial<PanelTabRow> = {}) =>
  ({
    id,
    memberId: "member-1",
    conversationId: CONVERSATION_ID,
    kind: "terminal",
    targetId: null,
    title: "Terminal",
    position: `a${id}`,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }) as PanelTabRow;

const setup = (
  conversationType: ConversationType = "claudeCode",
  activityEnabled: boolean = AGENT_CAPABILITIES[conversationType].activity,
  canWrite = false,
) => {
  const panels: ConversationPanelState[] = [];
  const destroy = $effect.root(() => {
    panels.push(
      new ConversationPanelState({
        conversationId: () => CONVERSATION_ID,
        conversationType: () => conversationType,
        activityEnabled: () => activityEnabled,
        canWrite: () => canWrite,
      }),
    );
  });
  flushSync();

  const [panel] = panels;
  if (!panel) throw new Error("panel was not created");

  return { panel, destroy };
};

const mutateCalls = () => zero.mutate.mock.calls.map(([args]) => args as Record<string, unknown>);

const addCalls = () => mutateCalls().filter((args) => "kind" in args);

const subagentRow = (id: string, createdAt: number) =>
  tabRow(id, { kind: "subagent", targetId: `task-${id}`, title: `Subagent ${id}`, createdAt });

beforeEach(() => {
  desktop.app = false;
  zero.rows = [];
  zero.mutate.mockReset();
  vi.mocked(toast).mockReset();
  vi.mocked(analytics.capture).mockReset();
});

describe("ConversationPanelState.openCommandTerminal", () => {
  it("opens a titled tab attached to the command, even for a reader", () => {
    const { panel, destroy } = setup();
    const signal = panel.focusSignal;

    panel.openCommandTerminal({ commandId: "command-1", command: "python3  -i\nscript.py" });

    expect(addCalls()).toStrictEqual([
      expect.objectContaining({
        conversationId: CONVERSATION_ID,
        kind: "commandTerminal",
        targetId: "command-1",
        title: "python3 -i script.py",
      }),
    ]);
    expect(useConversationPanelPreferences().activeTabFor(CONVERSATION_ID)).toBe(
      (addCalls()[0] as { id: string }).id,
    );
    expect(panel.sidePanelOpen).toBe(true);
    expect(panel.focusSignal).toBe(signal + 1);
    destroy();
  });

  it("focuses the tab already attached to the command instead of adding another", () => {
    zero.rows = [
      tabRow("1"),
      tabRow("2", { kind: "commandTerminal", targetId: "command-1", title: "python3" }),
    ];
    const { panel, destroy } = setup();

    panel.openCommandTerminal({ commandId: "command-1", command: "python3" });

    expect(addCalls()).toStrictEqual([]);
    expect(panel.activeTabId).toBe("2");
    destroy();
  });

  it("counts against the tab limit and explains why nothing opened", () => {
    zero.rows = Array.from({ length: PANEL_TAB_LIMIT }, (_, index) => tabRow(String(index)));
    const { panel, destroy } = setup();

    panel.openCommandTerminal({ commandId: "command-9", command: "python3" });

    expect(addCalls()).toStrictEqual([]);
    expect(toast).toHaveBeenCalledWith(
      `You can open up to ${PANEL_TAB_LIMIT} tabs here. Close one to open another.`,
    );
    destroy();
  });
});

describe("ConversationPanelState.openReview", () => {
  it("opens one Review tab for someone who can edit and records it", () => {
    const { panel, destroy } = setup("codex", false, true);

    panel.addTab("review");

    expect(addCalls()).toStrictEqual([
      expect.objectContaining({
        conversationId: CONVERSATION_ID,
        kind: "review",
        title: "Review",
      }),
    ]);
    expect(analytics.capture).toHaveBeenCalledWith("agent_review_opened", {
      conversation_id: CONVERSATION_ID,
      agent_kind: "codex",
    });
    expect(panel.sidePanelOpen).toBe(true);
    destroy();
  });

  it("reveals the Review tab that is already open instead of adding another", () => {
    zero.rows = [tabRow("1"), tabRow("2", { kind: "review", title: "Review" })];
    const { panel, destroy } = setup("claudeCode", true, true);

    panel.openReview();

    expect(addCalls()).toStrictEqual([]);
    expect(panel.activeTabId).toBe("2");
    destroy();
  });

  it("keeps readers out of Review", () => {
    const { panel, destroy } = setup();

    panel.openReview();

    expect(addCalls()).toStrictEqual([]);
    expect(analytics.capture).not.toHaveBeenCalled();
    destroy();
  });
});

const setupWithReviewWatch = () => {
  const onReviewOpened = vi.fn();
  const panels: ConversationPanelState[] = [];
  const destroy = $effect.root(() => {
    panels.push(
      new ConversationPanelState({
        conversationId: () => CONVERSATION_ID,
        conversationType: () => "claudeCode",
        activityEnabled: () => true,
        canWrite: () => true,
        onReviewOpened,
      }),
    );
  });
  flushSync();

  const [panel] = panels;
  if (!panel) throw new Error("panel was not created");

  return { panel, destroy, onReviewOpened };
};

describe("ConversationPanelState review opening", () => {
  it("tells its owner when the person opens Review from the menu", () => {
    const { panel, destroy, onReviewOpened } = setupWithReviewWatch();

    panel.addTab("review");

    expect(onReviewOpened).toHaveBeenCalledOnce();
    destroy();
  });

  it("tells its owner only when the person switches to the Review tab, not on mount", () => {
    zero.rows = [tabRow("1"), tabRow("2", { kind: "review", title: "Review" })];
    const { panel, destroy, onReviewOpened } = setupWithReviewWatch();

    expect(onReviewOpened).not.toHaveBeenCalled();

    panel.activate("1");
    expect(onReviewOpened).not.toHaveBeenCalled();

    panel.activate("2");
    expect(onReviewOpened).toHaveBeenCalledOnce();
    destroy();
  });
});

describe("ConversationPanelState activity surfaces", () => {
  it("opens one Activity tab for a reader, focuses it after that and records where it came from", () => {
    const { panel, destroy } = setup();

    expect(panel.menuKinds.map(({ kind }) => kind)).toStrictEqual([
      "terminal",
      "activity",
      "review",
      "browser",
    ]);
    expect(panel.canAdd("activity")).toBe(true);
    expect(panel.canAdd("terminal")).toBe(false);

    panel.addTab("activity");

    expect(addCalls()).toStrictEqual([
      expect.objectContaining({ kind: "activity", title: "Activity" }),
    ]);
    expect(addCalls()[0]).not.toHaveProperty("targetId");
    expect(analytics.capture).toHaveBeenCalledWith("agent_activity_opened", {
      conversation_id: CONVERSATION_ID,
      agent_kind: "claudeCode",
      activity_surface: "activity",
      source: "menu",
    });
    destroy();
  });

  it("shows a task's output by focusing the Activity tab that is already open", () => {
    zero.rows = [tabRow("1"), tabRow("2", { kind: "activity", title: "Activity" })];
    const { panel, destroy } = setup();

    panel.openActivity({ source: "transcript", taskId: "task-server" });

    expect(addCalls()).toStrictEqual([]);
    expect(panel.activeTabId).toBe("2");
    expect(panel.activityFocus).toStrictEqual({ taskId: "task-server", nonce: panel.focusSignal });
    expect(analytics.capture).toHaveBeenCalledWith(
      "agent_activity_opened",
      expect.objectContaining({ activity_surface: "activity", source: "transcript" }),
    );
    destroy();
  });

  it("opens a subagent tab titled with its description", () => {
    const { panel, destroy } = setup();

    panel.openSubagent({
      taskId: "task-audit",
      description: "  Audit the   billing webhooks ",
      source: "activity",
    });

    expect(addCalls()).toStrictEqual([
      expect.objectContaining({
        kind: "subagent",
        targetId: "task-audit",
        title: "Audit the billing webhooks",
      }),
    ]);
    expect(analytics.capture).toHaveBeenCalledWith("agent_activity_opened", {
      conversation_id: CONVERSATION_ID,
      agent_kind: "claudeCode",
      activity_surface: "subagent",
      source: "activity",
    });
    destroy();
  });

  it("shows Codex's Activity and subagent tabs now that it reports background agents", () => {
    zero.rows = [
      tabRow("1"),
      tabRow("2", { kind: "activity", title: "Activity" }),
      subagentRow("3", 0),
    ];
    const { panel, destroy } = setup("codex");

    expect(panel.menuKinds.map(({ kind }) => kind)).toStrictEqual([
      "terminal",
      "activity",
      "review",
      "browser",
    ]);
    expect(panel.tabs.map(({ id }) => id)).toStrictEqual(["1", "2", "3"]);
    destroy();
  });

  it("keeps Activity out of a Reintersect conversation while agents are off", () => {
    zero.rows = [tabRow("1"), tabRow("2", { kind: "activity", title: "Activity" })];
    const { panel, destroy } = setup("reintersect", false);

    expect(panel.menuKinds.map(({ kind }) => kind)).toStrictEqual([
      "terminal",
      "review",
      "browser",
    ]);
    expect(panel.tabs.map(({ id }) => id)).toStrictEqual(["1"]);

    panel.openActivity({ source: "transcript", taskId: "task-lint" });

    expect(mutateCalls()).toStrictEqual([]);
    expect(analytics.capture).not.toHaveBeenCalled();
    destroy();
  });
});

describe("ConversationPanelState focus requests", () => {
  it("hands focus to the tab it just opened, once", () => {
    zero.rows = [tabRow("1"), tabRow("2", { kind: "activity", title: "Activity" })];
    const { panel, destroy } = setup();

    panel.openSubagent({ taskId: "task-audit", description: "Audit", source: "activity" });

    const opened = (addCalls()[0] as { id: string }).id;

    expect(panel.claimFocus("2")).toBe(false);
    expect(panel.claimFocus(opened)).toBe(true);
    expect(panel.claimFocus(opened)).toBe(false);
    destroy();
  });

  it("aims a plain focus request at the active tab", () => {
    zero.rows = [tabRow("1"), tabRow("2", { kind: "activity", title: "Activity" })];
    const { panel, destroy } = setup();

    panel.activate("2");
    panel.requestFocus();

    expect(panel.claimFocus("1")).toBe(false);
    expect(panel.claimFocus("2")).toBe(true);
    destroy();
  });

  it("drops a task's output request once the Activity tab has shown it", () => {
    zero.rows = [tabRow("1", { kind: "activity", title: "Activity" })];
    const { panel, destroy } = setup();

    panel.openActivity({ source: "transcript", taskId: "task-server" });

    const { nonce } = panel.activityFocus ?? { nonce: -1 };

    panel.consumeActivityFocus(nonce - 1);

    expect(panel.activityFocus).toStrictEqual({ taskId: "task-server", nonce });

    panel.consumeActivityFocus(nonce);

    expect(panel.activityFocus).toBeUndefined();
    destroy();
  });
});

describe("ConversationPanelState subagent tabs at the tab limit", () => {
  it("replaces the least recently used subagent tab in its slot", () => {
    zero.rows = [
      tabRow("1"),
      subagentRow("2", 20),
      subagentRow("3", 10),
      subagentRow("4", 30),
      tabRow("5", { title: "Terminal 2" }),
      tabRow("6", { title: "Terminal 3" }),
      tabRow("7", { title: "Terminal 4" }),
      tabRow("8", { title: "Terminal 5" }),
    ];
    const { panel, destroy } = setup();

    panel.activate("3");
    panel.activate("2");
    panel.openSubagent({
      taskId: "task-9",
      description: "Trace the flaky test",
      source: "activity",
    });

    const [removal, addition, reorder] = mutateCalls();
    const added = addition as { id: string };

    expect(removal).toStrictEqual({ id: "4" });
    expect(addition).toStrictEqual(
      expect.objectContaining({ kind: "subagent", targetId: "task-9" }),
    );
    expect(reorder).toStrictEqual(
      expect.objectContaining({ id: added.id, beforeId: "3", afterId: "5" }),
    );
    expect(toast).not.toHaveBeenCalled();
    expect(useConversationPanelPreferences().activeTabFor(CONVERSATION_ID)).toBe(added.id);
    destroy();
  });

  it("prefers the oldest subagent tab nobody has looked at this session", () => {
    zero.rows = [
      subagentRow("1", 30),
      subagentRow("2", 10),
      ...Array.from({ length: PANEL_TAB_LIMIT - 2 }, (_, index) => tabRow(String(index + 3))),
    ];
    const { panel, destroy } = setup();

    panel.activate("2");
    panel.openSubagent({ taskId: "task-9", description: "Trace", source: "transcript" });

    expect(mutateCalls()[0]).toStrictEqual({ id: "1" });
    destroy();
  });

  it("keeps the limit toast when no subagent tab can make room", () => {
    zero.rows = Array.from({ length: PANEL_TAB_LIMIT }, (_, index) => tabRow(String(index)));
    const { panel, destroy } = setup();

    panel.openSubagent({ taskId: "task-9", description: "Trace", source: "transcript" });
    panel.openActivity({ source: "menu" });

    expect(mutateCalls()).toStrictEqual([]);
    expect(toast).toHaveBeenCalledTimes(2);
    expect(analytics.capture).not.toHaveBeenCalled();
    destroy();
  });
});

describe("ConversationPanelState browser tabs", () => {
  const browserRow = (id: string, targetId: string | null) =>
    tabRow(id, { kind: "browser", targetId, title: "Storefront" });

  it("opens a blank Browser tab for a reader", () => {
    const { panel, destroy } = setup();

    expect(panel.canAdd("browser")).toBe(true);

    panel.addTab("browser");

    expect(addCalls()).toStrictEqual([
      expect.objectContaining({ kind: "browser", targetId: null, path: null, title: "Browser" }),
    ]);
    expect(panel.sidePanelOpen).toBe(true);
    destroy();
  });

  it("comes back to the blank Browser tab instead of adding another", () => {
    zero.rows = [browserRow("1", null), tabRow("2")];
    const { panel, destroy } = setup();

    panel.activate("2");
    panel.addTab("browser");

    expect(addCalls()).toStrictEqual([]);
    expect(panel.activeTabId).toBe("1");
    destroy();
  });

  it("keeps one tab per preview and opens another preview beside it", () => {
    zero.rows = [browserRow("1", "preview-1")];
    const { panel, destroy } = setup();
    const request = { kind: "browser", path: "/checkout", title: "Docs" } as const;

    expect(panel.openTab({ ...request, targetId: "preview-1" })).toBe(true);
    expect(addCalls()).toStrictEqual([]);
    expect(panel.activeTabId).toBe("1");

    expect(panel.openTab({ ...request, targetId: "preview-2" })).toBe(true);
    expect(addCalls()).toStrictEqual([
      expect.objectContaining({ kind: "browser", targetId: "preview-2", path: "/checkout" }),
    ]);
    destroy();
  });

  it("hides the Browser tab and the tabs synced from the web inside the desktop app", () => {
    desktop.app = true;
    zero.rows = [tabRow("1"), browserRow("2", "preview-1")];
    const { panel, destroy } = setup();

    expect(panel.menuKinds.map(({ kind }) => kind)).toStrictEqual([
      "terminal",
      "activity",
      "review",
    ]);
    expect(panel.tabs.map(({ id }) => id)).toStrictEqual(["1"]);
    destroy();
  });
});

const setupWithApps = (appTab: AppTabState) => {
  const state = $state({ appTab });
  const panels: ConversationPanelState[] = [];
  const destroy = $effect.root(() => {
    panels.push(
      new ConversationPanelState({
        conversationId: () => CONVERSATION_ID,
        conversationType: () => "claudeCode",
        activityEnabled: () => true,
        canWrite: () => false,
        appTab: () => state.appTab,
      }),
    );
  });
  flushSync();

  const [panel] = panels;
  if (!panel) throw new Error("panel was not created");

  return { panel, state, destroy };
};

const appRow = (id: string, title = "App") => tabRow(id, { kind: "app", title });

describe("ConversationPanelState App tab", () => {
  it("lists App in the menu only while the conversation has an app preview", () => {
    const { panel, state, destroy } = setupWithApps({ availability: "absent", title: "App" });

    expect(panel.menuKinds.map(({ kind }) => kind)).not.toContain("app");

    state.appTab = { availability: "available", title: "Standup Poll" };
    flushSync();

    expect(panel.menuKinds.map(({ kind }) => kind).at(-1)).toBe("app");
    destroy();
  });

  it("opens one App tab from the menu for a reader and records the open", () => {
    const { panel, destroy } = setupWithApps({ availability: "available", title: "App" });

    panel.addTab("app");

    expect(addCalls()).toStrictEqual([
      expect.objectContaining({ conversationId: CONVERSATION_ID, kind: "app", title: "App" }),
    ]);
    expect(panel.sidePanelOpen).toBe(true);
    expect(analytics.capture).toHaveBeenCalledExactlyOnceWith("agent_preview_tab_opened", {
      conversation_id: CONVERSATION_ID,
      agent_kind: "claudeCode",
      tab_kind: "app",
      source: "menu",
    });
    destroy();
  });

  it("focuses the App tab that is already open instead of adding another", () => {
    zero.rows = [tabRow("1"), appRow("2")];
    const { panel, destroy } = setupWithApps({ availability: "available", title: "App" });

    expect(panel.openApp("card")).toBe(true);
    expect(addCalls()).toStrictEqual([]);
    expect(panel.activeTabId).toBe("2");
    destroy();
  });

  it("opens nothing while the conversation has no app preview", () => {
    const { panel, destroy } = setupWithApps({ availability: "absent", title: "App" });

    expect(panel.openApp("agent")).toBe(false);
    expect(addCalls()).toStrictEqual([]);
    expect(analytics.capture).not.toHaveBeenCalled();
    destroy();
  });

  it("keeps a restored App tab while the previews load and drops it once none are left", () => {
    zero.rows = [tabRow("1"), appRow("2")];
    const { panel, state, destroy } = setupWithApps({ availability: "pending", title: "App" });

    expect(panel.tabs.map(({ id }) => id)).toStrictEqual(["1", "2"]);

    state.appTab = { availability: "absent", title: "App" };
    flushSync();

    expect(panel.tabs.map(({ id }) => id)).toStrictEqual(["1"]);
    destroy();
  });

  it("names the App tab after the only app unless the member renamed it", () => {
    zero.rows = [appRow("1"), appRow("2", "Polls")];
    const { panel, destroy } = setupWithApps({ availability: "available", title: "Standup Poll" });

    expect(panel.tabs.map(({ title }) => title)).toStrictEqual(["Standup Poll", "Polls"]);
    destroy();
  });
});
