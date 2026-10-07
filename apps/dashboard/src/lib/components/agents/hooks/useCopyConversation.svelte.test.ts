import { assert, beforeEach, expect, it, vi } from "vitest";
import { useCopyConversation } from "./useCopyConversation.svelte";

interface CopyArgs {
  sourceConversationId: string;
  newConversationId: string;
  participantId: string;
  readStateId: string;
  throughAssistantMessageId?: string;
}

interface CopyMutationConfig {
  settlement: "authoritative";
  errorMessage?: string;
  onMutate: (args: CopyArgs) => number | undefined;
  onSuccess: (args: CopyArgs, context: number | undefined) => Promise<void>;
  onError: (failure: unknown, args: CopyArgs, context: number | undefined) => void;
}

const mocks = vi.hoisted(() => ({
  definition: undefined as (() => CopyMutationConfig) | undefined,
  prefetch: undefined as (() => { id?: string }) | undefined,
  loading: vi.fn(() => 123),
  dismiss: vi.fn(),
  success:
    vi.fn<
      (message: string, options: { action?: { label: string; onClick: () => void } }) => void
    >(),
  mutate: vi.fn<(args: CopyArgs) => Promise<void>>(),
  goto: vi.fn<(destination?: string) => Promise<void>>(() => Promise.resolve()),
  page: { url: new URL("https://app.test/agents/conversation-source") },
  serverResult: "success" as "success" | "failure",
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { ai: { copyConversation: "ai.copyConversation" } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (definition: () => CopyMutationConfig) => {
    mocks.definition = definition;

    return {
      isPending: false,
      mutate: async (args: CopyArgs) => {
        const configuration = definition();

        const context = configuration.onMutate(args);

        await mocks.mutate(args);
        if (mocks.serverResult === "success") await configuration.onSuccess(args, context);
        else configuration.onError({}, args, context);
      },
    };
  },
}));

vi.mock("svelte-sonner", () => ({
  toast: { loading: mocks.loading, dismiss: mocks.dismiss, success: mocks.success },
}));
vi.mock("$lib/prefetches/useAgentConversationPrefetch.svelte", () => ({
  useAgentConversationPrefetch: (options: () => { id?: string }) => {
    mocks.prefetch = options;
  },
}));

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/state", () => ({ page: mocks.page }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

const createCopyState = (conversationId: string | undefined) => {
  const holder: { state?: ReturnType<typeof useCopyConversation> } = {};
  const cleanup = $effect.root(() => {
    holder.state = useCopyConversation(() => conversationId);
  });
  const { state } = holder;
  assert(state);

  return { cleanup, state };
};

beforeEach(() => {
  mocks.definition = undefined;
  mocks.mutate.mockReset().mockResolvedValue(undefined);
  mocks.page.url = new URL("https://app.test/agents/conversation-source");
  mocks.goto.mockReset().mockImplementation((destination?: string) => {
    if (destination !== undefined) mocks.page.url = new URL(destination, mocks.page.url);

    return Promise.resolve();
  });
  mocks.loading.mockClear();
  mocks.dismiss.mockClear();
  mocks.success.mockClear();
  mocks.prefetch = undefined;
  mocks.serverResult = "success";
});

it("keeps full-copy callers uncut and navigates after authoritative success", async () => {
  const { cleanup, state } = createCopyState("conversation-source");

  const server = Promise.withResolvers<void>();
  mocks.mutate.mockReturnValueOnce(server.promise);
  const copying = state.copy();

  expect(mocks.loading).toHaveBeenCalledWith("Copying chat…");
  expect(mocks.prefetch?.().id).toBe(mocks.mutate.mock.calls[0]?.[0].newConversationId);
  expect(mocks.goto).not.toHaveBeenCalled();
  expect(mocks.success).not.toHaveBeenCalled();
  expect(mocks.dismiss).not.toHaveBeenCalled();

  server.resolve();
  await copying;

  const [args] = mocks.mutate.mock.calls[0] ?? [];
  expect(args?.sourceConversationId).toBe("conversation-source");
  expect(args).not.toHaveProperty("throughAssistantMessageId");
  expect(mocks.definition?.().settlement).toBe("authoritative");
  expect(mocks.definition?.().errorMessage).toBe("Couldn't copy this chat");
  expect(mocks.goto).toHaveBeenCalledWith(`/agents/${args?.newConversationId}`);
  expect(mocks.success).toHaveBeenCalledWith("Chat copied", { action: undefined });
  expect(mocks.dismiss).toHaveBeenCalledWith(123);
  expect(mocks.prefetch?.().id).toBeUndefined();

  cleanup();
});

it("passes the selected assistant message as the fork cutoff", async () => {
  const { cleanup, state } = createCopyState("conversation-source");
  mocks.serverResult = "failure";

  await state.fork("assistant-message");

  const [args] = mocks.mutate.mock.calls[0] ?? [];
  expect(args?.throughAssistantMessageId).toBe("assistant-message");
  expect(mocks.definition?.().errorMessage).toBe("Couldn't branch into a new chat");
  expect(mocks.goto).not.toHaveBeenCalled();
  expect(mocks.success).not.toHaveBeenCalled();
  expect(mocks.dismiss).not.toHaveBeenCalled();
  expect(mocks.prefetch?.().id).toBeUndefined();
  expect(state.isSuccess).toBe(false);

  cleanup();
});

it("does nothing when a conversation ID is unavailable", async () => {
  const { cleanup, state } = createCopyState(undefined);

  await state.fork("assistant-message");

  expect(mocks.mutate).not.toHaveBeenCalled();
  expect(mocks.goto).not.toHaveBeenCalled();

  cleanup();
});

it("shows a successful fork for one second before navigating", async () => {
  vi.useFakeTimers();
  const { cleanup, state } = createCopyState("conversation-source");

  try {
    const navigation = Promise.withResolvers<void>();
    mocks.goto.mockReturnValueOnce(navigation.promise);
    const copying = state.fork("assistant-message");
    await vi.advanceTimersByTimeAsync(0);

    expect(state.isSuccess).toBe(true);
    expect(mocks.loading).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(999);
    expect(mocks.goto).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.success).not.toHaveBeenCalled();
    mocks.page.url = new URL(
      `/agents/${mocks.mutate.mock.calls[0]?.[0].newConversationId}`,
      mocks.page.url,
    );
    navigation.resolve();
    await copying;

    expect(mocks.goto).toHaveBeenCalledWith(
      `/agents/${mocks.mutate.mock.calls[0]?.[0].newConversationId}`,
    );
    expect(mocks.success).toHaveBeenCalledWith(
      "You’re in the new chat. Replies here won’t change the original.",
      { action: undefined },
    );
    expect(state.isSuccess).toBe(false);
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});

it("offers Open when navigation is canceled and announces arrival only after retry", async () => {
  vi.useFakeTimers();
  const { cleanup, state } = createCopyState("conversation-source");

  try {
    mocks.goto.mockResolvedValueOnce(undefined);
    const copying = state.fork("assistant-message");
    await vi.advanceTimersByTimeAsync(1000);
    await copying;

    expect(mocks.page.url.pathname).toBe("/agents/conversation-source");
    expect(mocks.success).toHaveBeenCalledWith("Branch created", {
      action: { label: "Open", onClick: expect.any(Function) },
    });
    const options = mocks.success.mock.calls[0]?.[1];
    assert(options?.action);
    options.action.onClick();
    await vi.advanceTimersByTimeAsync(0);

    expect(mocks.page.url.pathname).toBe(
      `/agents/${mocks.mutate.mock.calls[0]?.[0].newConversationId}`,
    );
    expect(mocks.success).toHaveBeenLastCalledWith(
      "You’re in the new chat. Replies here won’t change the original.",
      { action: undefined },
    );
  } finally {
    cleanup();
    vi.useRealTimers();
  }
});
