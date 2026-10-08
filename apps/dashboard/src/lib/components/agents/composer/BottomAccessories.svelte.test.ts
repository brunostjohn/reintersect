import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BottomAccessories from "./BottomAccessories.svelte";

const mocks = vi.hoisted(() => ({
  mountEditor: vi.fn(),
  mountClientTools: vi.fn(),
  mountPicker: vi.fn(),
  mountLabel: vi.fn(),
  mountModelSelector: vi.fn(),
  mountRunSettings: vi.fn(),
  gateInputs: vi.fn(),
  refresh: vi.fn().mockResolvedValue(undefined),
}));
const gate = $state({ loading: true, blockedBy: undefined as "none" | undefined });
const models = $state({ isFetchedAfterMount: false, isError: false });
const clientTools = $state({ promptBlocked: false });
const flag = $state({ flagValue: false });
const phone = $state({ current: false });

vi.mock("@reintersect/tiptap-svelte", () => ({ Tiptap: () => mocks.mountEditor() }));
vi.mock("@tanstack/svelte-query", () => ({
  createQuery: () => models,
  useQueryClient: () => ({}),
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user-1" }),
}));
vi.mock("$lib/components/agents/hooks", () => ({
  useModelProviderGate: (inputs: () => unknown) => {
    mocks.gateInputs(inputs);
    return gate;
  },
  useClientTools: () => clientTools,
}));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({ useFeatureFlag: () => flag }));
vi.mock("./AgentPicker.svelte", () => ({
  default: (_anchor: unknown, props: unknown) => mocks.mountPicker(props),
}));
vi.mock("./AgentLabel.svelte", () => ({
  default: (_anchor: unknown, props: unknown) => mocks.mountLabel(props),
}));
vi.mock("./modelQueries", () => ({
  availableModelsQueryOptions: () => ({}),
  refreshAvailableModels: mocks.refresh,
}));
vi.mock("@reintersect/ui", async (importOriginal) => {
  class FakeIsPhone {
    get current() {
      return phone.current;
    }
  }

  return {
    ...(await importOriginal<typeof import("@reintersect/ui")>()),
    IsPhone: FakeIsPhone,
  };
});
vi.mock("./ModelSelector.svelte", () => ({
  default: (_anchor: unknown, props: unknown) => mocks.mountModelSelector(props),
}));
vi.mock("./RunSettingsMenu.svelte", () => ({
  default: (_anchor: unknown, props: unknown) => mocks.mountRunSettings(props),
}));
vi.mock("./NoModelProvider.svelte", () => ({ default: () => {} }));
vi.mock("./AttachmentMenu.svelte", () => ({ default: () => {} }));
vi.mock("./AttachmentRail.svelte", () => ({ default: () => {} }));
vi.mock("$lib/components/agents/clientTools/ClientToolResolver.svelte", () => ({
  default: (...args: unknown[]) => mocks.mountClientTools(...args),
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  gate.loading = true;
  gate.blockedBy = undefined;
  models.isFetchedAfterMount = false;
  models.isError = false;
  clientTools.promptBlocked = false;
  flag.flagValue = false;
  phone.current = false;
});

it("does not mount the prefilled editor until provider and model checks finish", async () => {
  render(BottomAccessories, {
    core: {
      session: { setModelOverrides: vi.fn(), chat: {} },
      generation: { isGenerating: false },
      composerSend: { canSteer: false },
      draftSharing: { circle: undefined, keepsPrivate: false, toggle: vi.fn() },
    },
    attachments: { items: [], hasAttachments: false },
    tiptap: { isAttached: false, isBlank: false },
  } as unknown as ComponentProps<typeof BottomAccessories>);

  expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
  expect(mocks.mountEditor).not.toHaveBeenCalled();

  gate.loading = false;
  await tick();
  expect(screen.getByRole("status", { name: "Loading" })).toBeTruthy();
  expect(mocks.mountEditor).not.toHaveBeenCalled();

  gate.blockedBy = "none";
  models.isFetchedAfterMount = true;
  await tick();
  expect(mocks.mountEditor).not.toHaveBeenCalled();

  gate.blockedBy = undefined;
  models.isError = true;
  await tick();
  expect(screen.getByRole("alert").textContent).toContain("Models unavailable");
  expect(mocks.mountEditor).not.toHaveBeenCalled();
  await fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(mocks.refresh).toHaveBeenCalledOnce();

  models.isError = false;
  await waitFor(() => expect(mocks.mountEditor).toHaveBeenCalledOnce());
});

it.each(["loading", "error"])(
  "keeps writable-chat Stop available during model %s",
  async (status) => {
    const stop = vi.fn();
    gate.loading = false;
    models.isError = status === "error";

    render(BottomAccessories, {
      core: {
        conversationId: "chat-1",
        canWrite: true,
        session: { setModelOverrides: vi.fn(), chat: {} },
        generation: { isGenerating: true, stop },
        composerSend: { canSteer: false },
        draftSharing: { circle: undefined, keepsPrivate: false, toggle: vi.fn() },
      },
      attachments: { items: [], hasAttachments: false },
      tiptap: { isAttached: false, isBlank: true },
    } as unknown as ComponentProps<typeof BottomAccessories>);

    await fireEvent.click(screen.getByRole("button", { name: "Stop generating" }));
    expect(stop).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).toBeNull();

    clientTools.promptBlocked = true;
    await tick();
    expect(mocks.mountClientTools).toHaveBeenCalledOnce();
  },
);

it("does not bypass model errors for a read-only conversation", () => {
  gate.loading = false;
  models.isError = true;

  render(BottomAccessories, {
    core: {
      conversationId: "chat-1",
      canWrite: false,
      session: { setModelOverrides: vi.fn(), chat: {} },
      generation: { isGenerating: true },
      composerSend: { canSteer: false },
      draftSharing: { circle: undefined, keepsPrivate: false, toggle: vi.fn() },
    },
    attachments: { items: [], hasAttachments: false },
    tiptap: { isAttached: false, isBlank: true },
  } as unknown as ComponentProps<typeof BottomAccessories>);

  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Stop generating" })).toBeNull();
  expect(mocks.mountClientTools).not.toHaveBeenCalled();
});

interface AgentCoreOptions {
  readonly conversationId?: string;
  readonly agentLocked: boolean;
  readonly conversationType: "reintersect" | "claudeCode" | "codex";
}

const renderBar = ({ conversationId, agentLocked, conversationType }: AgentCoreOptions) => {
  gate.loading = false;
  models.isFetchedAfterMount = true;

  render(BottomAccessories, {
    core: {
      conversationId,
      agentLocked,
      conversationType,
      canWrite: conversationId !== undefined,
      session: { setModelOverrides: vi.fn(), setAgentOverride: vi.fn(), chat: {} },
      generation: { isGenerating: false },
      composerSend: { canSteer: false },
      draftSharing: { circle: undefined, keepsPrivate: false, toggle: vi.fn() },
    },
    attachments: { items: [], hasAttachments: false },
    tiptap: { isAttached: false, isBlank: true },
  } as unknown as ComponentProps<typeof BottomAccessories>);
};

const lastGateInputs = () => mocks.gateInputs.mock.calls.at(-1)?.[0]();

it("offers the agent picker on a new conversation once the rollout flag is on", () => {
  flag.flagValue = true;
  renderBar({ agentLocked: false, conversationType: "reintersect" });

  expect(mocks.mountPicker).toHaveBeenCalledOnce();
  expect(mocks.mountPicker.mock.calls[0]?.[0]).toMatchObject({ selected: "reintersect" });
  expect(mocks.mountLabel).not.toHaveBeenCalled();
  expect(lastGateInputs()).toMatchObject({ lockedAgent: undefined });
});

it("shows no agent control on a new conversation while the flag is off", () => {
  renderBar({ agentLocked: false, conversationType: "reintersect" });

  expect(mocks.mountPicker).not.toHaveBeenCalled();
  expect(mocks.mountLabel).not.toHaveBeenCalled();
});

it("labels a locked harness conversation and gates on its provider even with the flag off", () => {
  renderBar({
    conversationId: "chat-1",
    agentLocked: true,
    conversationType: "codex",
  });

  expect(mocks.mountLabel.mock.calls[0]?.[0]).toMatchObject({ agent: "codex" });
  expect(mocks.mountPicker).not.toHaveBeenCalled();
  expect(lastGateInputs()).toMatchObject({ lockedAgent: "codex" });
});

it("labels a Reintersect conversation only when the flag is on", () => {
  renderBar({ conversationId: "chat-1", agentLocked: true, conversationType: "reintersect" });
  expect(mocks.mountLabel).not.toHaveBeenCalled();
  cleanup();

  flag.flagValue = true;
  renderBar({ conversationId: "chat-1", agentLocked: true, conversationType: "reintersect" });
  expect(mocks.mountLabel.mock.calls[0]?.[0]).toMatchObject({ agent: "reintersect" });
});

it("renders no agent control while an existing conversation's row is still loading", () => {
  flag.flagValue = true;
  renderBar({ conversationId: "chat-1", agentLocked: false, conversationType: "reintersect" });

  expect(mocks.mountPicker).not.toHaveBeenCalled();
  expect(mocks.mountLabel).not.toHaveBeenCalled();
});

it("folds agent, model and effort into one run settings menu on a phone", () => {
  phone.current = true;
  flag.flagValue = true;
  renderBar({ agentLocked: false, conversationType: "reintersect" });

  expect(mocks.mountPicker.mock.calls[0]?.[0]).toMatchObject({
    selected: "reintersect",
    menu: expect.any(Function),
  });
  expect(mocks.mountModelSelector).not.toHaveBeenCalled();
  cleanup();
  vi.clearAllMocks();

  renderBar({ conversationId: "chat-1", agentLocked: true, conversationType: "codex" });

  expect(mocks.mountRunSettings.mock.calls[0]?.[0]).toMatchObject({
    agent: "codex",
    chatId: "chat-1",
  });
  expect(mocks.mountPicker).not.toHaveBeenCalled();
  expect(mocks.mountLabel).not.toHaveBeenCalled();
  expect(mocks.mountModelSelector).not.toHaveBeenCalled();
});
