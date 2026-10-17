import type { ConversationFixtureOptions } from "$lib/components/ui/sidebar/agents/conversations.test-state.svelte";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { tick } from "svelte";
import { toast } from "svelte-sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import AgentItem from "$lib/components/ui/sidebar/agents/AgentItem.svelte";
import { conversationFixture } from "$lib/components/ui/sidebar/agents/conversations.test-state.svelte";
import { PREFETCH_INTENT_REST_MS } from "$lib/prefetches/usePrefetchIntent.svelte";

const prefetch = vi.hoisted(() => vi.fn());

const mutate = vi.fn((_mutation: unknown) => ({
  client: Promise.resolve({ type: "success" as const }),
  server: Promise.resolve({ type: "success" as const }),
}));

interface StubMutationOptions<TArgs> {
  mutator: (args: TArgs) => unknown;
  onMutate?: (args: TArgs) => unknown;
  onSuccess?: (args: TArgs, context: unknown) => unknown;
}

const stubZeroMutation = <TArgs>(options: () => StubMutationOptions<TArgs>) => ({
  isPending: false,
  isPendingFor: () => false,
  mutate: async (args: TArgs) => {
    mutate(options().mutator(args));
    const context = await options().onMutate?.(args);
    await options().onSuccess?.(args, context);
  },
});

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$app/state", () => ({
  page: { url: new URL("http://localhost/agents"), state: {} },
}));

vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal()),
  useZero: () => ({ mutate }),
  usePrefetch: prefetch,
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate }),
  useZeroMutation: <TArgs>(options: () => StubMutationOptions<TArgs>) => stubZeroMutation(options),
  useZeroQuery: () => ({ current: undefined }),
  useRowSync: () => undefined,
}));

vi.mock("@reintersect/zero", () => ({
  getAgentConversationOpenQueries: ({ conversationId }: { conversationId: string }) => ({
    conversation: { kind: "conversation", conversationId },
    rootMessages: { kind: "roots", conversationId },
    firstEventPage: { kind: "events", conversationId },
    queuedMessages: { kind: "queued", conversationId },
    panelTabs: { kind: "panelTabs", conversationId },
    startedFromPost: undefined,
    copiedFrom: undefined,
  }),
  queries: {
    ai: {
      conversation: (args: unknown) => ({ kind: "conversation", args }),
    },
    circles: { myCircles: vi.fn() },
    orgs: { orgMembers: vi.fn() },
  },
  mutators: {
    ai: {
      conversationTitle: (args: { id: string; title: string }) => ({
        mutator: "ai.conversationTitle",
        args,
      }),
      markConversationRead: (args: {
        conversationId: string;
        readStateId: string;
        lastReadAt: number;
      }) => ({
        mutator: "ai.markConversationRead",
        args,
      }),
      markConversationUnread: (args: { conversationId: string; readStateId: string }) => ({
        mutator: "ai.markConversationUnread",
        args,
      }),
      deleteConversation: (args: { id: string }) => ({
        mutator: "ai.deleteConversation",
        args,
      }),
      archiveConversation: (args: { id: string }) => ({
        mutator: "ai.archiveConversation",
        args,
      }),
      unarchiveConversation: (args: { id: string }) => ({
        mutator: "ai.unarchiveConversation",
        args,
      }),
    },
    notifications: {
      markReadByReadKey: (args: { readKey: string }) => ({
        mutator: "notifications.markReadByReadKey",
        args,
      }),
    },
  },
}));

const AGENT: ConversationFixtureOptions = {
  id: "conversation-1",
  title: "Ship the thing",
  conversationType: "reintersect",
  memberId: "member-me",
  ongoingStreamId: null,
  hasError: false,
  archivedAt: null,
  toolApprovals: [],
};

const ARCHIVED_AGENT: ConversationFixtureOptions = { ...AGENT, archivedAt: 1000 };

const AUTH_CONTEXT = new Map([
  [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-1" }],
]);

const renderItem = (agent: ConversationFixtureOptions) =>
  render(AgentItem, {
    props: { agent: conversationFixture(agent) } as never,
    context: AUTH_CONTEXT,
  });

const openMenu = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));

  return screen.findByRole("menuitem", { name: "Rename" });
};

const startRenaming = async () => {
  await fireEvent.click(await openMenu());

  return screen.findByLabelText<HTMLInputElement>("Conversation title");
};

const archiveFromMenu = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));

  expect(mutate).toHaveBeenCalledWith({
    mutator: "ai.archiveConversation",
    args: { id: "conversation-1" },
  });
};

const undoArchive = async () => {
  await waitFor(() => {
    expect(toast.success).toHaveBeenCalledWith("Conversation archived", expect.anything());
  });

  const action = vi.mocked(toast.success).mock.calls.at(-1)?.[1]?.action;
  if (action && "onClick" in action) action.onClick(new MouseEvent("click") as never);

  await waitFor(() => {
    expect(mutate).toHaveBeenLastCalledWith({
      mutator: "ai.unarchiveConversation",
      args: { id: "conversation-1" },
    });
  });
};

beforeEach(() => {
  cleanup();
  mutate.mockClear();
  prefetch.mockClear();
  vi.mocked(goto).mockClear();
  vi.spyOn(toast, "success").mockClear();
  page.url.href = "http://localhost/agents";
});

describe("AgentItem", () => {
  it("warms the opened chat's first-frame queries only while the sidebar link has intent", async () => {
    renderItem(AGENT);
    const options = () => prefetch.mock.calls.map(([getOptions]) => getOptions());
    expect(options().every(({ queries }) => queries === undefined)).toBe(true);
    const link = screen.getByRole("link", { name: /Ship the thing/ });
    await fireEvent.focusIn(link);
    expect(options().filter(({ queries }) => queries !== undefined)).toHaveLength(5);
    await fireEvent.focusOut(link);
    expect(options().every(({ queries }) => queries === undefined)).toBe(true);
  });

  it("warms the chat only once the pointer rests on its sidebar link", async () => {
    vi.useFakeTimers();

    try {
      renderItem(AGENT);
      const options = () => prefetch.mock.calls.map(([getOptions]) => getOptions());
      const link = screen.getByRole("link", { name: /Ship the thing/ });
      const move = new Event("pointermove");
      Object.defineProperty(move, "movementX", { value: 3 });

      await fireEvent(link, move);
      expect(options().every(({ queries }) => queries === undefined)).toBe(true);
      vi.advanceTimersByTime(PREFETCH_INTENT_REST_MS);
      await tick();
      expect(options().filter(({ queries }) => queries !== undefined)).toHaveLength(5);
      await fireEvent.pointerLeave(link);
      expect(options().every(({ queries }) => queries === undefined)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows no warning on a conversation that ended cleanly", () => {
    renderItem(AGENT);

    expect(screen.queryByLabelText("Last reply failed")).toBeNull();
  });

  it("warns on a conversation whose last response failed", () => {
    renderItem({ ...AGENT, hasError: true });

    expect(screen.getByLabelText("Last reply failed")).toBeTruthy();
  });

  it("prefers the streaming spinner over the warning while a new turn is running", () => {
    renderItem({ ...AGENT, hasError: true, ongoingStreamId: "stream-1" });

    expect(screen.queryByLabelText("Last reply failed")).toBeNull();
  });

  it("shows the approval mark while the conversation waits for an approval", () => {
    renderItem({
      ...AGENT,
      ongoingStreamId: "stream-1",
      toolApprovals: [{ status: "Pending", expiresAt: Date.now() + 60_000 }],
    });

    expect(screen.getByLabelText("Waiting for approval")).toBeTruthy();
  });

  it("drops the approval mark once the approval is answered", () => {
    renderItem({
      ...AGENT,
      toolApprovals: [{ status: "Approved", expiresAt: Date.now() + 60_000 }],
    });

    expect(screen.queryByLabelText("Waiting for approval")).toBeNull();
  });

  it("marks an unread agent started conversation with the accent dot", () => {
    renderItem({
      ...AGENT,
      systemEvents: { kind: "agent_initiation" },
      lastRespondedAt: 2,
      lastRespondedById: "member-other",
    });

    expect(screen.getByText("Your agent started this")).toBeTruthy();
    expect(
      screen.getByTestId("agentButton").closest("li")?.getAttribute("data-sidebar-unread"),
    ).toBe("true");
    expect(screen.queryByText("Unread response from a teammate")).toBeNull();
  });

  it("keeps the teammate dot on a conversation the agent did not start", () => {
    renderItem({ ...AGENT, lastRespondedAt: 2, lastRespondedById: "member-other" });

    expect(screen.getByText("Unread response from a teammate")).toBeTruthy();
    expect(
      screen.getByTestId("agentButton").closest("li")?.getAttribute("data-sidebar-ambient"),
    ).toBe("true");
    expect(
      screen.getByTestId("agentButton").closest("li")?.getAttribute("data-sidebar-unread"),
    ).toBe("false");
    expect(screen.queryByText("Your agent started this")).toBeNull();
  });

  it("clears the accent dot once the conversation has been opened", () => {
    renderItem({
      ...AGENT,
      systemEvents: { kind: "agent_initiation" },
      lastRespondedAt: 2,
      lastRespondedById: "member-other",
      readStates: { lastReadAt: 3 },
    });

    expect(screen.queryByText("Your agent started this")).toBeNull();
  });

  it("falls back to New chat when the conversation has no title yet", () => {
    renderItem({ ...AGENT, title: null });

    expect(screen.getByText("New chat")).toBeTruthy();
  });

  it("saves the trimmed title on enter", async () => {
    renderItem(AGENT);
    const input = await startRenaming();

    await fireEvent.input(input, { target: { value: "  Renamed thing  " } });
    await fireEvent.keyDown(input, { key: "Enter" });

    expect(mutate).toHaveBeenCalledOnce();
    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.conversationTitle",
      args: { id: "conversation-1", title: "Renamed thing" },
    });
    expect(screen.queryByLabelText("Conversation title")).toBeNull();
  });

  it("saves the title when the input loses focus", async () => {
    renderItem(AGENT);
    const input = await startRenaming();

    await fireEvent.input(input, { target: { value: "Renamed by blur" } });
    await fireEvent.blur(input);

    expect(mutate).toHaveBeenCalledOnce();
    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.conversationTitle",
      args: { id: "conversation-1", title: "Renamed by blur" },
    });
  });

  it("discards the edit on escape, including the blur that follows it", async () => {
    renderItem(AGENT);
    const input = await startRenaming();

    await fireEvent.input(input, { target: { value: "Never saved" } });
    await fireEvent.keyDown(input, { key: "Escape" });
    await fireEvent.blur(input);

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Ship the thing")).toBeTruthy();
  });

  it("saves nothing when the title is cleared or unchanged", async () => {
    renderItem(AGENT);
    const blanked = await startRenaming();

    await fireEvent.input(blanked, { target: { value: "   " } });
    await fireEvent.keyDown(blanked, { key: "Enter" });

    const unchanged = await startRenaming();

    await fireEvent.keyDown(unchanged, { key: "Enter" });

    expect(mutate).not.toHaveBeenCalled();
  });

  it("blocks renaming a conversation the agent has not titled yet", async () => {
    renderItem({ ...AGENT, title: "New Chat" });

    const item = await openMenu();

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("marks a response the member has never opened as unread", () => {
    renderItem({ ...AGENT, lastRespondedAt: 2000, readStates: null });

    expect(screen.getByText("Unread response")).toBeTruthy();
  });

  it("clears the dot once the member has read past the last response", () => {
    renderItem({ ...AGENT, lastRespondedAt: 2000, readStates: { lastReadAt: 3000 } });

    expect(screen.queryByText("Unread response")).toBeNull();
  });

  it("holds the dot back until the running generation finishes", () => {
    renderItem({
      ...AGENT,
      lastRespondedAt: 2000,
      readStates: { lastReadAt: 1000 },
      ongoingStreamId: "stream-1",
    });

    expect(screen.queryByText("Unread response")).toBeNull();
  });

  it("marks the conversation read from the menu", async () => {
    renderItem({ ...AGENT, lastRespondedAt: 2000, readStates: { lastReadAt: 1000 } });

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Mark as read" }));

    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({ mutator: "ai.markConversationRead" }),
    );
    expect(mutate).toHaveBeenCalledWith({
      mutator: "notifications.markReadByReadKey",
      args: { readKey: "agentConversation::conversation-1" },
    });
  });

  it("marks the conversation unread from the menu once it has been read", async () => {
    renderItem({ ...AGENT, lastRespondedAt: 2000, readStates: { lastReadAt: 3000 } });

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Mark as unread" }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.markConversationUnread",
      args: { conversationId: "conversation-1", readStateId: expect.any(String) },
    });
  });

  it("holds the read toggle back until the running generation finishes", async () => {
    renderItem({
      ...AGENT,
      lastRespondedAt: 2000,
      readStates: { lastReadAt: 1000 },
      ongoingStreamId: "stream-1",
    });

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    const item = await screen.findByRole("menuitem", { name: "Mark as read" });

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("disables the read toggle when the agent has never responded", async () => {
    renderItem(AGENT);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    const item = await screen.findByRole("menuitem", { name: "Mark as unread" });

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("offers Archive instead of Delete on an active conversation", async () => {
    renderItem(AGENT);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));

    expect(await screen.findByRole("menuitem", { name: "Archive" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Delete" })).toBeNull();
  });

  it("archives and undoes a conversation that is not open without navigating", async () => {
    renderItem(AGENT);

    await archiveFromMenu();
    await undoArchive();

    expect(goto).not.toHaveBeenCalled();
  });

  it("returns to the composer when archiving the open conversation, and back to it on undo", async () => {
    page.url.href = "http://localhost/agents/conversation-1";
    renderItem(AGENT);

    await archiveFromMenu();
    await waitFor(() => {
      expect(goto).toHaveBeenCalledWith("/agents");
    });

    page.url.href = "http://localhost/agents";
    await undoArchive();

    expect(goto).toHaveBeenLastCalledWith("/agents/conversation-1");
  });

  it("deletes an archived conversation after confirming the dialog", async () => {
    renderItem(ARCHIVED_AGENT);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Delete" }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.deleteConversation",
      args: { id: "conversation-1" },
    });
    expect(goto).not.toHaveBeenCalled();
  });

  it("returns to the composer when deleting the open conversation", async () => {
    page.url.href = "http://localhost/agents/conversation-1";
    renderItem(ARCHIVED_AGENT);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(goto).toHaveBeenCalledWith("/agents");
    });
  });
});

describe("AgentItem mobile drawer", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("767"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("restores focus to the opener after marking a conversation unread", async () => {
    renderItem({ ...AGENT, lastRespondedAt: 2000, readStates: { lastReadAt: 3000 } });
    const opener = screen.getByRole("button", { name: "Conversation actions" });
    await fireEvent.click(opener);
    const action = await screen.findByRole<HTMLButtonElement>("button", { name: "Mark as unread" });
    expect(action.disabled).toBe(false);
    action.focus();
    await fireEvent.click(action);

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Conversation actions" })).toBeNull(),
    );
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.markConversationUnread",
      args: { conversationId: "conversation-1", readStateId: expect.any(String) },
    });
  });

  it("focuses the rename input after the drawer closes and saves the edit", async () => {
    renderItem(AGENT);
    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Rename" }));
    const input = await screen.findByLabelText<HTMLInputElement>("Conversation title");

    expect(screen.queryByRole("dialog", { name: "Conversation actions" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(input));
    await fireEvent.input(input, { target: { value: "Renamed conversation" } });
    await fireEvent.keyDown(input, { key: "Enter" });

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.conversationTitle",
      args: { id: "conversation-1", title: "Renamed conversation" },
    });
  });
});
