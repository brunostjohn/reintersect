import type { ConversationType } from "@reintersect/database/browser";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { toast } from "svelte-sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { turnStateFixture } from "$lib/story/turnStateFixtures";
import AgentChatRowTestHost from "./AgentChatRowTestHost.svelte";

const mutate = vi.fn((_mutation: unknown) => ({
  client: Promise.resolve({ type: "success" as const }),
  server: Promise.resolve({ type: "success" as const }),
}));

interface StubMutationOptions<TArgs> {
  mutator: (args: TArgs) => unknown;
  onSuccess?: (args: TArgs, context: undefined) => unknown;
}

const stubZeroMutation = <TArgs>(options: () => StubMutationOptions<TArgs>) => ({
  isPending: false,
  isPendingFor: () => false,
  mutate: async (args: TArgs) => {
    mutate(options().mutator(args));
    await options().onSuccess?.(args, undefined);
  },
});
const rowInteractive = { ready: true };

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$lib/hooks", () => ({ useRowInteractive: () => rowInteractive }));

vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal()),
  useZero: () => ({ mutate }),
  usePrefetch: vi.fn(),
}));

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({ mutate }),
  useZeroMutation: <TArgs>(options: () => StubMutationOptions<TArgs>) => stubZeroMutation(options),
  useZeroQuery: () => ({ current: undefined }),
  useRowSync: () => undefined,
}));

vi.mock("@reintersect/zero", () => ({
  getAgentConversationOpenQueries: vi.fn(),
  queries: {
    ai: { conversation: vi.fn() },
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

interface ConversationFixture {
  id: string;
  title: string | null;
  toolApprovals: ReadonlyArray<{ status: string; expiresAt: number }>;
  conversationType?: ConversationType;
  memberId?: string;
  lastMessageAt: number;
  ongoingStreamId?: string | null;
  hasError?: boolean;
  lastRespondedAt?: number | null;
  readStates?: { lastReadAt: number } | null;
  modelProvider?: string | null;
  modelId?: string | null;
  reasoningEffort?: string | null;
  messageCount?: number;
  lastRespondedById?: string | null;
  systemEvents?: { kind: string } | null;
  archivedAt?: number | null;
  todos?: ReadonlyArray<{ id: string; title: string; status: string }> | null;
  codingSandbox?: { repositories: ReadonlyArray<Record<string, unknown>> } | null;
  summaries?: ReadonlyArray<{ summary: string }>;
}

const CONVERSATION: ConversationFixture = {
  id: "conversation-1",
  title: "Ship the thing",
  toolApprovals: [],
  conversationType: "reintersect",
  memberId: "member-me",
  lastMessageAt: new Date(2026, 0, 1).getTime(),
  ongoingStreamId: null,
  hasError: false,
  messageCount: 0,
  archivedAt: null,
};

const ARCHIVED_CONVERSATION: ConversationFixture = {
  ...CONVERSATION,
  archivedAt: new Date(2026, 0, 2).getTime(),
};

const NOW = new Date(2026, 0, 1, 18).getTime();

const conversationRow = ({
  ongoingStreamId = null,
  hasError = false,
  messageCount = 0,
  todos = null,
  ...conversation
}: ConversationFixture) => ({
  ...conversation,
  ...turnStateFixture({ id: conversation.id, ongoingStreamId, hasError, messageCount, todos }),
});

const renderRow = (
  conversation: ConversationFixture,
  previousConversation?: ConversationFixture | null,
  pinned = false,
) =>
  render(AgentChatRowTestHost, {
    props: {
      conversation: conversationRow(conversation),
      previousConversation:
        previousConversation == null ? previousConversation : conversationRow(previousConversation),
      now: NOW,
      pinned,
    } as never,
    context: new Map([[AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: "user-1" }]]),
  });

const openMenu = async () => {
  await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));

  return screen.findByRole("menuitem", { name: "Rename" });
};

const startRenaming = async () => {
  await fireEvent.click(await openMenu());

  return screen.findByLabelText<HTMLInputElement>("Conversation title");
};

beforeEach(() => {
  cleanup();
  mutate.mockClear();
  rowInteractive.ready = true;
});

describe("AgentChatRow", () => {
  it("links to the conversation", () => {
    renderRow(CONVERSATION);

    expect(screen.getByRole("link").getAttribute("href")).toBe("/agents/conversation-1");
  });

  it("falls back to New chat when the conversation has no title yet", () => {
    renderRow({ ...CONVERSATION, title: null });

    expect(screen.getByText("New chat")).toBeTruthy();
  });

  it("shows the stored placeholder title as New chat", () => {
    renderRow({ ...CONVERSATION, title: "New Chat" });

    expect(screen.getByText("New chat")).toBeTruthy();
  });

  it("leads with the agent's kind while it is idle", () => {
    renderRow({ ...CONVERSATION, conversationType: "claudeCode" });

    expect(screen.getByText("Claude Code")).toBeTruthy();
  });

  it("shows the working cue and the step on a running conversation", () => {
    renderRow({
      ...CONVERSATION,
      ongoingStreamId: "stream-1",
      todos: [
        { id: "a", title: "Reproduce the flake", status: "completed" },
        { id: "b", title: "Pin the clock", status: "in_progress" },
      ],
    });

    expect(screen.getByText("Responding")).toBeTruthy();
    expect(screen.getByText("Working: Pin the clock")).toBeTruthy();
  });

  it("warns on a conversation whose last response failed", () => {
    renderRow({ ...CONVERSATION, hasError: true });

    expect(screen.getAllByText("Last reply failed")).toHaveLength(2);
  });

  it("puts the pull request the agent opened on the second line with a link out", () => {
    renderRow({
      ...CONVERSATION,
      codingSandbox: {
        repositories: [
          {
            owner: "reintersect",
            name: "reintersect",
            pullRequestNumber: 1712,
            pullRequestState: "open",
            pullRequestUrl: "https://github.com/reintersect/reintersect/pull/1712",
          },
        ],
      },
      summaries: [{ summary: "Opened a draft PR." }],
    });

    expect(screen.getByText("Opened PR #1712 in reintersect/reintersect")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the pull request" }).getAttribute("href")).toBe(
      "https://github.com/reintersect/reintersect/pull/1712",
    );
  });

  it("falls back to the latest summary, then the step count, then the message count", () => {
    renderRow({ ...CONVERSATION, summaries: [{ summary: "Wrote three headlines." }] });
    expect(screen.getByText("Wrote three headlines.")).toBeTruthy();
    cleanup();

    renderRow({
      ...CONVERSATION,
      todos: [
        { id: "a", title: "Write", status: "completed" },
        { id: "b", title: "Ship", status: "pending" },
      ],
    });
    expect(screen.getByText("1 of 2 steps done")).toBeTruthy();
    cleanup();

    renderRow({ ...CONVERSATION, messageCount: 12 });
    expect(screen.getByText("12 messages")).toBeTruthy();
  });

  it("marks a pinned conversation with the pin and leaves others unmarked", () => {
    renderRow(CONVERSATION, null, true);

    expect(screen.getByLabelText("Pinned")).toBeTruthy();

    cleanup();
    renderRow(CONVERSATION);

    expect(screen.queryByLabelText("Pinned")).toBeNull();
  });

  it("dates the last message on the row", () => {
    const { container } = renderRow(CONVERSATION);

    expect(container.querySelector("time")?.getAttribute("datetime")).toBe(
      new Date(CONVERSATION.lastMessageAt).toISOString(),
    );
  });

  it("labels the first loaded row with its recency group", () => {
    renderRow(CONVERSATION, undefined);

    expect(screen.getByText("Today")).toBeTruthy();
  });

  it("labels a group boundary between loaded neighbours", () => {
    renderRow({ ...CONVERSATION, lastMessageAt: new Date(2025, 11, 31).getTime() }, CONVERSATION);

    expect(screen.getByText("Yesterday")).toBeTruthy();
  });

  it("suppresses the group label when the neighbour above is unloaded", () => {
    renderRow(CONVERSATION, null);

    expect(screen.queryByText("Today")).toBeNull();
  });

  it("suppresses the group label within the same group", () => {
    renderRow(CONVERSATION, {
      ...CONVERSATION,
      id: "conversation-0",
      lastMessageAt: CONVERSATION.lastMessageAt + 60_000,
    });

    expect(screen.queryByText("Today")).toBeNull();
  });

  it("prefers the streaming status over the warning while a new turn is running", () => {
    renderRow({ ...CONVERSATION, hasError: true, ongoingStreamId: "stream-1" });

    expect(screen.queryByText("Last reply failed")).toBeNull();
    expect(screen.getByText("Responding")).toBeTruthy();
  });

  it("marks a response the member has never opened as unread", () => {
    renderRow({ ...CONVERSATION, lastRespondedAt: 2000, readStates: null });

    expect(screen.getByText("Unread response")).toBeTruthy();
  });

  it("clears the dot once the member has read past the last response", () => {
    renderRow({ ...CONVERSATION, lastRespondedAt: 2000, readStates: { lastReadAt: 3000 } });

    expect(screen.queryByText("Unread response")).toBeNull();
  });

  it("marks an unread agent started conversation with the accent dot", () => {
    renderRow({
      ...CONVERSATION,
      lastRespondedAt: 2000,
      lastRespondedById: "member-other",
      readStates: null,
      systemEvents: { kind: "agent_initiation" },
    });

    expect(screen.getByText("Your agent started this")).toBeTruthy();
    expect(screen.queryByText("Unread response from a teammate")).toBeNull();
  });

  it("holds the dot back until the running generation finishes", () => {
    renderRow({
      ...CONVERSATION,
      lastRespondedAt: 2000,
      readStates: { lastReadAt: 1000 },
      ongoingStreamId: "stream-1",
    });

    expect(screen.queryByText("Unread response")).toBeNull();
  });

  it("keeps the actions button mounted but closed until the row is interactive", () => {
    rowInteractive.ready = false;
    renderRow(CONVERSATION);

    expect(
      screen.getByRole("button", { name: "Conversation actions" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("saves the trimmed title on enter", async () => {
    renderRow(CONVERSATION);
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

  it("discards the edit on escape, including the blur that follows it", async () => {
    renderRow(CONVERSATION);
    const input = await startRenaming();

    await fireEvent.input(input, { target: { value: "Never saved" } });
    await fireEvent.keyDown(input, { key: "Escape" });
    await fireEvent.blur(input);

    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByText("Ship the thing")).toBeTruthy();
  });

  it("blocks renaming a conversation the agent has not titled yet", async () => {
    renderRow({ ...CONVERSATION, title: "New Chat" });

    const item = await openMenu();

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it.each([
    ["reintersect", true],
    ["claudeCode", false],
    ["codex", false],
  ] as const)("offers Make a copy on a %s conversation: %s", async (conversationType, offered) => {
    renderRow({ ...CONVERSATION, conversationType });

    await openMenu();

    expect(screen.queryByRole("menuitem", { name: "Make a copy" }) !== null).toBe(offered);
  });

  it("marks the conversation read from the menu", async () => {
    renderRow({ ...CONVERSATION, lastRespondedAt: 2000, readStates: { lastReadAt: 1000 } });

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
    renderRow({ ...CONVERSATION, lastRespondedAt: 2000, readStates: { lastReadAt: 3000 } });

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Mark as unread" }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.markConversationUnread",
      args: { conversationId: "conversation-1", readStateId: expect.any(String) },
    });
  });

  it("holds the read toggle back until the running generation finishes", async () => {
    renderRow({
      ...CONVERSATION,
      lastRespondedAt: 2000,
      readStates: { lastReadAt: 1000 },
      ongoingStreamId: "stream-1",
    });

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    const item = await screen.findByRole("menuitem", { name: "Mark as read" });

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("disables the read toggle when the agent has never responded", async () => {
    renderRow(CONVERSATION);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    const item = await screen.findByRole("menuitem", { name: "Mark as unread" });

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("archives instead of deleting an active conversation, with an undo", async () => {
    const success = vi.spyOn(toast, "success");
    renderRow(CONVERSATION);

    await openMenu();
    expect(screen.queryByRole("menuitem", { name: "Delete" })).toBeNull();
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Archive" }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.archiveConversation",
      args: { id: "conversation-1" },
    });

    const [message, options] = success.mock.calls.at(-1) ?? [];
    const action = options?.action;

    expect(message).toBe("Conversation archived");
    expect(action).toMatchObject({ label: "Undo" });

    if (action && "onClick" in action) action.onClick(new MouseEvent("click") as never);

    expect(mutate).toHaveBeenLastCalledWith({
      mutator: "ai.unarchiveConversation",
      args: { id: "conversation-1" },
    });
  });

  it("unarchives an archived conversation", async () => {
    renderRow(ARCHIVED_CONVERSATION);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Unarchive" }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.unarchiveConversation",
      args: { id: "conversation-1" },
    });
  });

  it("deletes an archived conversation after confirming the dialog", async () => {
    renderRow(ARCHIVED_CONVERSATION);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    expect(screen.queryByRole("menuitem", { name: "Archive" })).toBeNull();
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Delete" }));

    expect(mutate).toHaveBeenCalledWith({
      mutator: "ai.deleteConversation",
      args: { id: "conversation-1" },
    });
  });

  it("does not delete when the dialog is cancelled", async () => {
    renderRow(ARCHIVED_CONVERSATION);

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(mutate).not.toHaveBeenCalled();
  });

  it("offers neither archive nor delete on a conversation shared with the caller", async () => {
    renderRow({ ...CONVERSATION, memberId: "member-owner" });

    await fireEvent.click(screen.getByRole("button", { name: "Conversation actions" }));
    await screen.findByRole("menuitem", { name: "Copy link" });

    expect(screen.queryByRole("menuitem", { name: "Archive" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Delete" })).toBeNull();
  });
});
