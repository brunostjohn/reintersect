<script lang="ts">
  import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
  import type { ConversationListCore } from "$lib/components/agents/conversation";
  import type { AssistantMessageRow } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";
  import { transcriptRows } from "@reintersect/database/agentTranscript";
  import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
  import AssistantMessageActions from "./AssistantMessageActions.svelte";

  type Scenario = "ready" | "pending" | "failed" | "hidden" | "loading" | "empty";

  interface Props {
    scenario?: Scenario;
  }

  const { scenario = "ready" }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const messageId = "assistant-story";
  const settledSummary = transcriptRows({
    conversationId: "conversation-story",
    parentEvent: { id: "event-story", sortPath: "event-story" },
    message: { id: messageId, parts: [{ type: "text", text: "The answer stands on its own." }] },
    settled: true,
  }).message.transcriptSummary;
  const summary = $derived.by(() => {
    if (scenario === "loading") return undefined;
    if (scenario === "empty") return { ...settledSummary, partCount: 0 };

    return settledSummary;
  });
  const message: AssistantMessageRow = {
    id: messageId,
    message: {},
    createdAt: 1,
    completedAt: 2,
    feedback: [],
    reactions: [],
  };
  const turn = $derived<TurnView>({
    messageId,
    isLatest: true,
    turnActive: false,
    chainsActive: false,
    settled: true,
    continuesBelow: false,
    message,
    summary,
    timing: undefined,
    startedAt: undefined,
    revealPending: false,
    streaming: false,
    citations: new Map(),
    inlineAttachmentIds: new Set(),
    attachments: [],
    liveItems: () => [],
    openChainPatch: () => undefined,
    line: () => DEFAULT_WORKING_LINE,
  });
  const core = $derived({
    conversationId: "conversation-story",
    reactionsEnabled: false,
    feedbackApi: undefined,
    turnRewrite: { regenerate: () => undefined },
    turns: { lastAssistantMessageId: messageId },
    turnSettled: true,
    latestTurnCompacted: false,
    capabilities:
      scenario === "hidden" ? AGENT_CAPABILITIES.claudeCode : AGENT_CAPABILITIES.reintersect,
  } as unknown as ConversationListCore);

  setIsPhoneContext();
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
  setStoryZero(
    () => ({ current: [], details: UNKNOWN }),
    () => {
      if (scenario === "pending") return new Promise(() => undefined);
      if (scenario === "failed") return Promise.reject(new Error("Server rejected the fork"));

      return Promise.resolve();
    },
  );
</script>

<QueryClientProvider client={queryClient}>
  <Toaster />
  <Tooltip.Provider>
    <main class="min-h-[18rem] bg-background py-10 text-foreground">
      <div class="group mx-auto w-full max-w-3xl px-6">
        <p class="text-sm leading-relaxed">
          The answer stands on its own. Branch into a new chat to continue from this reply.
        </p>
        <AssistantMessageActions {core} {turn} {message} {summary} interactive />
      </div>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
