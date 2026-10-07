<script lang="ts">
  import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
  import type { ConversationListCore } from "./types.ts";
  import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
  import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import {
    SUBAGENT_STORY_CONVERSATION_ID,
    subagentStoryRows,
  } from "$lib/components/agents/panel/activity/subagentStoryRows";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import AgentMessageList from "./AgentMessageList.svelte";

  interface Props {
    state?: "loading" | "empty" | "error" | "populated";
  }

  const { state: scenario = "populated" }: Props = $props();

  const CONVERSATION_ID = SUBAGENT_STORY_CONVERSATION_ID;
  const MESSAGE_TEXT =
    "The launch review is ready. I grouped the open decisions, owners, and follow-up dates so the team can confirm them in one pass.";
  const NOW_MS = Date.now();
  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rows = subagentStoryRows({
    parts: [mainAgentMessagePart(MESSAGE_TEXT)],
    settled: true,
    startedAt: NOW_MS - 30_000,
  });
  const message = rows.events.find(
    ({ assistantMessage }) => assistantMessage != null,
  )?.assistantMessage;
  const turn = {
    messageId: message?.id ?? "assistant-story",
    message,
    summary: message?.transcriptSummary as TranscriptSummary | undefined,
    isLatest: true,
    turnActive: false,
    chainsActive: false,
    settled: true,
    continuesBelow: false,
    timing: undefined,
    startedAt: NOW_MS - 30_000,
    revealPending: false,
    streaming: false,
    citations: new Map(),
    inlineAttachmentIds: new Set(),
    attachments: [],
    liveItems: () => [],
    openChainPatch: () => undefined,
    line: () => DEFAULT_WORKING_LINE,
  };
  const core = {
    conversationId: CONVERSATION_ID,
    conversationType: "reintersect",
    capabilities: AGENT_CAPABILITIES.reintersect,
    turns: {
      listTailRows: [],
      lastAssistantMessageId: message?.id,
      view: () => turn,
    },
    turnPhase: "settled",
    turnSettled: true,
    latestTurnCompacted: false,
    reactionsEnabled: false,
    canWrite: false,
    hasMultipleParticipants: false,
    selfAuthor: undefined,
    feedbackApi: undefined,
    turnRewrite: {},
    composerSend: {},
  } as unknown as ConversationListCore;

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setStoryZero((queryName) => {
    if (queryName !== "ai.conversationEvents") return { current: undefined, details: UNKNOWN };
    if (scenario === "loading") return { current: undefined, details: UNKNOWN };
    if (scenario === "error") return { current: undefined, details: ERRORED };

    return { current: scenario === "empty" ? [] : rows.events, details: COMPLETE };
  });

  let scroller = $state<HTMLElement | null>(null);
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="bg-background text-foreground">
      <div bind:this={scroller} class="mx-auto h-[640px] w-full max-w-3xl overflow-y-auto px-4">
        <AgentMessageList
          {core}
          {scroller}
          endInset={0}
          messageActions={false}
          permalinks={false}
        />
      </div>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
