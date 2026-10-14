import type { ExecuteRun, RunPhase } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { tick } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import AgentRunMenuItemsTest from "./AgentRunMenuItems.test.svelte";

const VIEWER = "member-me";
const OWNER = "member-owner";

interface ShareGrant {
  memberId?: string;
  teamId?: string;
  permission: string;
}

const state = vi.hoisted(() => ({
  conversation: undefined as
    | { sharedWithMembers: ShareGrant[]; sharedWithCircles: ShareGrant[] }
    | undefined,
  myCircles: [] as { teamId: string }[],
  gateBlocked: false,
  gateInputs: undefined as (() => { lockedAgent?: string }) | undefined,
  harnessFlag: true,
  nativeShare: true,
}));

const capture = vi.hoisted(() => vi.fn());
const mutate = vi.fn();
const executePost = vi.fn();

vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("svelte-sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("$lib/sharing", () => ({
  sharePermalink: vi.fn(),
  supportsNativeShare: () => state.nativeShare,
}));

vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lower: "agent", title: "Agent" }),
}));

vi.mock("$lib/hooks", () => ({ useExecutePost: () => executePost }));

vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({
    get flagValue() {
      return state.harnessFlag;
    },
  }),
}));

vi.mock("$lib/components/agents/hooks", () => ({
  useModelProviderGate: (inputs: () => { lockedAgent?: string }) => {
    state.gateInputs = inputs;

    return {
      get blocked() {
        return state.gateBlocked;
      },
    };
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate }),
  useZeroQuery: (query: () => { name: string }) => ({
    get current() {
      return query().name === "conversation" ? state.conversation : state.myCircles;
    },
  }),
}));

vi.mock("@reintersect/zero", () => ({
  queries: {
    ai: { conversation: (args: { id: string }) => ({ name: "conversation", args }) },
    circles: { myCircles: () => ({ name: "myCircles" }) },
  },
  mutators: {
    ai: {
      muteConversation: (args: unknown) => ({ mutator: "ai.muteConversation", args }),
      unmuteConversation: (args: unknown) => ({ mutator: "ai.unmuteConversation", args }),
    },
  },
}));

const AUTH_CONTEXT = new Map([[AUTH_CTX_KEY, { memberId: VIEWER, orgId: "org-1", userId: "u-1" }]]);

const run = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "conversation-1",
    memberId: OWNER,
    conversationType: "reintersect",
    modelProvider: "OpenAICodex",
    modelId: "gpt-5.1-codex",
    reasoningEffort: null,
    mutes: undefined,
    ...overrides,
  }) as unknown as ExecuteRun;

const renderMenu = (phase: RunPhase, overrides: Record<string, unknown> = {}) =>
  render(AgentRunMenuItemsTest, {
    props: { phase, run: run(overrides) },
    context: AUTH_CONTEXT,
  });

const menuItem = (name: string) => screen.queryByRole("menuitem", { name });

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  state.conversation = { sharedWithMembers: [], sharedWithCircles: [] };
  state.myCircles = [];
  state.gateBlocked = false;
  state.gateInputs = undefined;
  state.harnessFlag = true;
  state.nativeShare = true;
});

describe("AgentRunMenuItems", () => {
  it.each<RunPhase>(["queued", "running", "awaiting"])(
    "offers Stop and withholds Run again and Delete while the run is %s",
    async (phase) => {
      renderMenu(phase, { memberId: VIEWER });

      expect(await screen.findByRole("menuitem", { name: "Stop" })).toBeTruthy();
      expect(menuItem("Run again")).toBeNull();
      expect(menuItem("Delete run")).toBeNull();
    },
  );

  it.each<RunPhase>(["settled", "failed"])(
    "offers Run again and Delete to the owner of a %s run and withholds Stop",
    async (phase) => {
      renderMenu(phase, { memberId: VIEWER });

      expect(await screen.findByRole("menuitem", { name: "Run again" })).toBeTruthy();
      expect(menuItem("Delete run")).toBeTruthy();
      expect(menuItem("Stop")).toBeNull();
    },
  );

  it("withholds Run again while the provider gate is blocked but keeps Delete", async () => {
    state.gateBlocked = true;

    renderMenu("settled", { memberId: VIEWER });

    expect(await screen.findByRole("menuitem", { name: "Delete run" })).toBeTruthy();
    expect(menuItem("Run again")).toBeNull();
  });

  it("disables Run again on a run with no recorded model", async () => {
    renderMenu("settled", { memberId: VIEWER, modelProvider: null });

    const item = await screen.findByRole("menuitem", { name: "Run again" });

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("runs a Reintersect run again on Reintersect with its model", async () => {
    renderMenu("settled", { memberId: VIEWER });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Run again" }));

    expect(state.gateInputs?.().lockedAgent).toBe("reintersect");
    expect(executePost).toHaveBeenCalledWith({
      postId: "post-1",
      teamId: "team-1",
      agent: "reintersect",
      model: { provider: "OpenAICodex", modelId: "gpt-5.1-codex", reasoningEffort: undefined },
      source: "run_menu",
      skippedDialog: true,
    });
  });

  it("keeps a Claude Code run on Claude Code when it runs again", async () => {
    renderMenu("failed", {
      memberId: VIEWER,
      conversationType: "claudeCode",
      modelProvider: "AnthropicClaudeCode",
      modelId: "claude-opus-5-5",
      reasoningEffort: "high",
    });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Run again" }));

    expect(state.gateInputs?.().lockedAgent).toBe("claudeCode");
    expect(executePost).toHaveBeenCalledWith(
      expect.objectContaining({
        agent: "claudeCode",
        model: {
          provider: "AnthropicClaudeCode",
          modelId: "claude-opus-5-5",
          reasoningEffort: "high",
        },
      }),
    );
  });

  it("disables Run again when the recorded model is not one the run's agent allows", async () => {
    renderMenu("settled", { memberId: VIEWER, conversationType: "claudeCode" });

    const item = await screen.findByRole("menuitem", { name: "Run again" });

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("hides Run again on a Codex run while the agent choice is switched off", async () => {
    state.harnessFlag = false;

    renderMenu("settled", { memberId: VIEWER, conversationType: "codex" });

    expect(await screen.findByRole("menuitem", { name: "Delete run" })).toBeTruthy();
    expect(menuItem("Run again")).toBeNull();
  });

  it("withholds Delete from somebody who does not own the run", async () => {
    renderMenu("settled");

    expect(await screen.findByRole("menuitem", { name: "Open" })).toBeTruthy();
    expect(menuItem("Delete run")).toBeNull();
  });

  it("offers Stop to a member holding a readWrite grant", async () => {
    state.conversation = {
      sharedWithMembers: [{ memberId: VIEWER, permission: "readWrite" }],
      sharedWithCircles: [],
    };

    renderMenu("running");

    expect(await screen.findByRole("menuitem", { name: "Stop" })).toBeTruthy();
  });

  it("offers Stop through a readWrite circle grant the viewer belongs to", async () => {
    state.conversation = {
      sharedWithMembers: [],
      sharedWithCircles: [{ teamId: "team-1", permission: "readWrite" }],
    };
    state.myCircles = [{ teamId: "team-1" }];

    renderMenu("running");

    expect(await screen.findByRole("menuitem", { name: "Stop" })).toBeTruthy();
  });

  it("withholds Stop from a read-only viewer", async () => {
    state.conversation = {
      sharedWithMembers: [{ memberId: VIEWER, permission: "read" }],
      sharedWithCircles: [{ teamId: "team-1", permission: "read" }],
    };
    state.myCircles = [{ teamId: "team-1" }];

    renderMenu("running");

    expect(await screen.findByRole("menuitem", { name: "Open" })).toBeTruthy();
    expect(menuItem("Stop")).toBeNull();
  });

  it("keeps sharing actions directly accessible", async () => {
    renderMenu("settled", { memberId: VIEWER });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Share run")).toBeTruthy();
  });

  it("hides the native share entry where the browser has no share sheet", async () => {
    state.nativeShare = false;

    renderMenu("settled", { memberId: VIEWER });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Share run")).toBeNull();
  });

  it("offers to mute a run nobody has muted yet", async () => {
    renderMenu("settled", { memberId: VIEWER });

    expect(await screen.findByRole("menuitem", { name: "Mute notifications" })).toBeTruthy();
    expect(menuItem("Unmute notifications")).toBeNull();
  });

  it("offers to unmute a muted run", async () => {
    renderMenu("settled", { memberId: VIEWER, mutes: { id: "mute-1" } });

    expect(await screen.findByRole("menuitem", { name: "Unmute notifications" })).toBeTruthy();
    expect(menuItem("Mute notifications")).toBeNull();
  });

  it("hides Insert into reply until a reply composer is registered", async () => {
    renderMenu("settled", { memberId: VIEWER });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Insert into reply")).toBeNull();
  });

  it("inserts the run into the reply as an agent conversation mention", async () => {
    const { component } = render(AgentRunMenuItemsTest, {
      props: { run: run({ title: "Replica drift triage" }), phase: "settled", composer: true },
      context: AUTH_CONTEXT,
    });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Insert into reply" }));
    await tick();

    expect(component.insertedMentions()).toEqual([
      {
        itemType: "agentConversation",
        id: "conversation-1",
        text: "Replica drift triage",
        contextLabel: null,
      },
    ]);
    expect(capture).toHaveBeenCalledWith("post_link_inserted", {
      kind: "agent_conversation",
      source: "agent_runs",
    });
  });

  it("falls back to the agent noun when the run has no title", async () => {
    const { component } = render(AgentRunMenuItemsTest, {
      props: { run: run({ title: null }), phase: "settled", composer: true },
      context: AUTH_CONTEXT,
    });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Insert into reply" }));
    await tick();

    expect(component.insertedMentions()[0]?.text).toBe("Agent run");
  });
});

describe("AgentRunMenuItems for a run started from a direct message", () => {
  const renderDirectMenu = (phase: RunPhase, overrides: Record<string, unknown> = {}) =>
    render(AgentRunMenuItemsTest, {
      props: { phase, run: run(overrides), fromPost: false },
      context: AUTH_CONTEXT,
    });

  it.each<RunPhase>(["settled", "failed"])(
    "offers everything but Run again to the person who asked once the run is %s",
    async (phase) => {
      renderDirectMenu(phase, { memberId: VIEWER });

      expect(await screen.findByRole("menuitem", { name: "Open" })).toBeTruthy();
      expect(menuItem("Copy link")).toBeTruthy();
      expect(menuItem("Share run")).toBeTruthy();
      expect(menuItem("Mute notifications")).toBeTruthy();
      expect(menuItem("Delete run")).toBeTruthy();
      expect(menuItem("Run again")).toBeNull();
      expect(menuItem("Insert into reply")).toBeNull();
      expect(executePost).not.toHaveBeenCalled();
    },
  );

  it("lets the other person stop the run through their share, and not delete it", async () => {
    state.conversation = {
      sharedWithMembers: [{ memberId: VIEWER, permission: "readWrite" }],
      sharedWithCircles: [],
    };

    renderDirectMenu("running");

    expect(await screen.findByRole("menuitem", { name: "Stop" })).toBeTruthy();
    expect(menuItem("Delete run")).toBeNull();
  });

  it("gives the other person no Delete once the run has finished", async () => {
    state.conversation = {
      sharedWithMembers: [{ memberId: VIEWER, permission: "readWrite" }],
      sharedWithCircles: [],
    };

    renderDirectMenu("settled");

    expect(await screen.findByRole("menuitem", { name: "Open" })).toBeTruthy();
    expect(menuItem("Delete run")).toBeNull();
    expect(menuItem("Run again")).toBeNull();
  });
});
