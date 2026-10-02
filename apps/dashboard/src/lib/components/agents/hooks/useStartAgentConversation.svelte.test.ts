import type { PendingSend } from "./pendingSendTypes";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadQuestionGate } from "$lib/search/questionGate.svelte";
import { useStartAgentConversation } from "./useStartAgentConversation.svelte";

interface MutationArgs {
  readonly userMessage: { readonly id: string };
  readonly conversationId: string;
}

interface MutationOptions {
  readonly onSuccess?: (args: MutationArgs) => void;
  readonly onError?: (failure: unknown, args: MutationArgs) => void;
}

const SELECTION = { modelId: "gpt-5", provider: "OpenAICodex", reasoningEffort: undefined };

const mocks = vi.hoisted(() => ({
  listedModel: "listed-model",
  queryEnabled: false,
  flag: true,
  ready: true,
  selection: undefined as unknown,
  resolved: undefined as unknown,
  remembered: undefined as unknown,
  ensureQueryData: vi.fn(),
  mutate: vi.fn(),
  outcome: "success" as "success" | "error",
  goto: vi.fn(() => Promise.resolve()),
  capture: vi.fn(),
  pending: new Map<string, PendingSend>(),
}));

vi.mock("@reintersect/zero", () => ({
  mutators: { ai: { startGeneration: (args: MutationArgs) => args } },
}));
vi.mock("@tanstack/svelte-query", () => ({
  createQuery: (options: () => { enabled: boolean }) => {
    mocks.queryEnabled = options().enabled;

    return {
      get data() {
        return mocks.ready && options().enabled ? { models: [mocks.listedModel] } : undefined;
      },
    };
  },
  useQueryClient: () => ({ ensureQueryData: mocks.ensureQueryData }),
}));
vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => "session-1" }));
vi.mock("$lib/components/agents/composer/modelQueries", () => ({
  availableModelsQueryOptions: (userId: string) => ({ queryKey: ["available-models", userId] }),
}));
vi.mock("$lib/components/agents/model", () => ({ markSendReveal: () => 1000 }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: "user-1" }),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => MutationOptions) => ({
    mutate: (args: MutationArgs) => {
      mocks.mutate(args);

      const invocation = options();

      if (mocks.outcome === "success") invocation.onSuccess?.(args);
      else invocation.onError?.(new Error("rejected"), args);

      return Promise.resolve();
    },
  }),
}));
vi.mock("$lib/hooks/useFeatureFlag.svelte", () => ({
  useFeatureFlag: () => ({
    get flagValue() {
      return mocks.flag;
    },
  }),
}));
vi.mock("$lib/preferences/agentModel.svelte", () => ({
  LastAgentModelStore: class FakeLastAgentModelStore {
    resolve(models: readonly unknown[]) {
      return models.includes(mocks.listedModel) ? mocks.selection : mocks.resolved;
    }

    get remembered() {
      return mocks.remembered;
    }
  },
}));
vi.mock("./pendingSendContext.svelte", () => ({ usePendingSendContext: () => mocks.pending }));

const mount = (options?: Parameters<typeof useStartAgentConversation>[0]) => {
  const created: { hook?: ReturnType<typeof useStartAgentConversation> } = {};
  const dispose = $effect.root(() => {
    created.hook = useStartAgentConversation(options);
  });

  flushSync();

  if (!created.hook) throw new Error("hook was not created");

  return { hook: created.hook, dispose };
};

describe("useStartAgentConversation", () => {
  beforeEach(() => {
    mocks.flag = true;
    mocks.ready = true;
    mocks.selection = SELECTION;
    mocks.resolved = undefined;
    mocks.remembered = undefined;
    mocks.outcome = "success";
    mocks.pending.clear();
  });

  it("keeps the models query idle until the caller enables it", () => {
    const { dispose } = mount({ enabled: () => false });

    expect(mocks.queryEnabled).toBe(false);
    dispose();
  });

  it("starts a conversation with the default model and navigates to it", async () => {
    mocks.outcome = "error";

    const { hook, dispose } = mount();

    expect(hook.enabled).toBe(true);
    expect(hook.hasModel).toBe(true);
    expect(await hook.start("  what shipped last week?  ", "hybrid")).toBe("started");

    const [args] = mocks.mutate.mock.calls[0] as [MutationArgs & Record<string, unknown>];

    expect(args).toMatchObject({
      conversationType: "reintersect",
      modelId: "gpt-5",
      modelProvider: "OpenAICodex",
      posthogSessionId: "session-1",
      attachmentIds: [],
      userMessage: {
        content: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "what shipped last week?" }] },
          ],
        },
      },
    });
    expect(mocks.pending.get(args.userMessage.id)?.status).toBe("failed");
    expect(mocks.goto).toHaveBeenCalledExactlyOnceWith(`/agents/${args.conversationId}`, {
      state: { activeAgentConversationId: args.conversationId },
    });
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("search_agent_asked", {
      query_length: 23,
      question_detected: true,
      search_mode: "hybrid",
    });

    dispose();
  });

  it("clears the pending receipt once the server accepts the start", async () => {
    const { hook, dispose } = mount();

    await hook.start("summarise the roadmap", "keyword");

    expect(mocks.pending.size).toBe(0);

    dispose();
  });

  it("starts without the search event when the ask did not come from search", async () => {
    const { hook, dispose } = mount();

    expect(await hook.start("Draft a follow-up email to Northwind")).toBe("started");
    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledOnce();
    expect(mocks.capture).not.toHaveBeenCalled();

    dispose();
  });

  it("loads the model list before resolving the model when it is not ready", async () => {
    mocks.ready = false;
    mocks.selection = undefined;
    mocks.ensureQueryData.mockResolvedValue({ models: [] });

    const { hook, dispose } = mount();

    expect(hook.ready).toBe(false);
    expect(await hook.start("hello", "instant")).toBe("no_model");
    expect(mocks.ensureQueryData).toHaveBeenCalledExactlyOnceWith({
      queryKey: ["available-models", "user-1"],
    });
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();

    mocks.resolved = SELECTION;

    expect(await hook.start("hello", "instant")).toBe("started");

    dispose();
  });

  it("starts with the remembered model without waiting for the model list", async () => {
    mocks.ready = false;
    mocks.selection = undefined;
    mocks.remembered = SELECTION;

    const { hook, dispose } = mount();

    expect(await hook.start("hello", "instant")).toBe("started");
    expect(mocks.ensureQueryData).not.toHaveBeenCalled();
    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mocks.goto).toHaveBeenCalledOnce();

    dispose();
  });

  it("reports a failed model lookup instead of rejecting", async () => {
    mocks.ready = false;
    mocks.ensureQueryData.mockRejectedValueOnce(new Error("offline"));

    const { hook, dispose } = mount();

    expect(await hook.start("hello", "instant")).toBe("failed");
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.goto).not.toHaveBeenCalled();

    dispose();
  });

  it("only loads the model list when the agents flag is on", () => {
    mocks.flag = false;

    const { hook, dispose } = mount();

    expect(mocks.queryEnabled).toBe(false);
    expect(hook.ready).toBe(false);

    dispose();
  });

  it("rejects blank text and a disabled agents flag", async () => {
    const { hook, dispose } = mount();

    expect(await hook.start("   ", "instant")).toBe("rejected");

    mocks.flag = false;

    expect(await hook.start("hello", "instant")).toBe("rejected");
    expect(mocks.mutate).not.toHaveBeenCalled();

    dispose();
  });

  it("reads question_detected from the grammar once the gate is ready", async () => {
    await loadQuestionGate();

    const { hook, dispose } = mount();

    await hook.start("what a mess", "keyword");

    expect(mocks.capture).toHaveBeenLastCalledWith("search_agent_asked", {
      query_length: 11,
      question_detected: false,
      search_mode: "keyword",
    });

    await hook.start("what's the deploy command", "keyword");

    expect(mocks.capture).toHaveBeenLastCalledWith("search_agent_asked", {
      query_length: 25,
      question_detected: true,
      search_mode: "keyword",
    });

    dispose();
  });
});
