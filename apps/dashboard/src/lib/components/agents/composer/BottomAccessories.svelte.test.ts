import type { ComponentProps } from "svelte";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BottomAccessories from "./BottomAccessories.svelte";

const mocks = vi.hoisted(() => ({
  mountEditor: vi.fn(),
  mountClientTools: vi.fn(),
  refresh: vi.fn().mockResolvedValue(undefined),
}));
const gate = $state({ loading: true, blockedBy: undefined as "none" | undefined });
const models = $state({ isFetchedAfterMount: false, isError: false });
const clientTools = $state({ promptBlocked: false });

vi.mock("@reintersect/tiptap-svelte", () => ({ Tiptap: () => mocks.mountEditor() }));
vi.mock("@tanstack/svelte-query", () => ({
  createQuery: () => models,
  useQueryClient: () => ({}),
}));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user-1" }),
}));
vi.mock("$lib/components/agents/hooks", () => ({
  useModelProviderGate: () => gate,
  useClientTools: () => clientTools,
}));
vi.mock("./modelQueries", () => ({
  availableModelsQueryOptions: () => ({}),
  refreshAvailableModels: mocks.refresh,
}));
vi.mock("./ModelSelector.svelte", () => ({ default: () => {} }));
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
});

it("does not mount the prefilled editor until provider and model checks finish", async () => {
  render(BottomAccessories, {
    core: {
      session: { setModelOverrides: vi.fn(), chat: {} },
      generation: { isGenerating: false },
      composerSend: { canSteer: false },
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
    },
    attachments: { items: [], hasAttachments: false },
    tiptap: { isAttached: false, isBlank: true },
  } as unknown as ComponentProps<typeof BottomAccessories>);

  expect(screen.getByRole("alert")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Stop generating" })).toBeNull();
  expect(mocks.mountClientTools).not.toHaveBeenCalled();
});
