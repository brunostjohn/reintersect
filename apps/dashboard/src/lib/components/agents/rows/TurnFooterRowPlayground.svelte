<script lang="ts">
  import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import type {
    AgentSegmentEventRow,
    AssistantMessageRow,
    MessageAttachment,
    MessageReaction,
  } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";
  import type { WaitingScenario } from "./turnWaitingStoryFixtures";
  import {
    projectItemPreview,
    TRANSCRIPT_FOOTER_ANCHOR,
  } from "@reintersect/database/agentTranscript";
  import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import ActivityStoryProvider from "$lib/components/agents/activity/ActivityStoryProvider.svelte";
  import { UNKNOWN } from "$lib/components/agents/storyZero";
  import { DEFAULT_WORKING_LINE } from "$lib/components/agents/workingLines";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import TurnFooterRow from "./TurnFooterRow.svelte";
  import { scenarioTailRows, scenarioTasks } from "./turnWaitingStoryFixtures";

  type TextSegmentsState = "loading" | "error" | "empty" | "populated";

  type MessageSource = "roots" | "footer" | "none";

  interface Props {
    textSegments?: TextSegmentsState;
    source?: MessageSource;
    settled?: boolean;
    reactions?: boolean;
    attachments?: boolean;
    continuesBelow?: boolean;
    compact?: boolean;
    waiting?: WaitingScenario;
    readOnly?: boolean;
  }

  const {
    textSegments = "populated",
    source = "roots",
    settled = true,
    reactions = false,
    attachments = false,
    continuesBelow = false,
    compact = false,
    waiting = "none",
    readOnly = false,
  }: Props = $props();

  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };

  const MESSAGE_ID = "assistant-story";

  const COPY_SYNC_DELAY_MS = 1500;

  const ANSWER = `The queue drains oldest first, so a message you add now lands behind the two already waiting.
Reorder them from the panel if something needs to jump ahead.`;

  const SUMMARY = {
    partCount: 3,
    stepCount: 1,
    lastSegment: {
      anchor: 2,
      kind: "text",
      complete: true,
      firstStepIndex: 0,
      lastStepIndex: 0,
      summary: null,
    },
    chainCount: 1,
    lastText: ANSWER,
    pendingClientTools: [],
    outcome: null,
    latestProgress: null,
    latestActivity: null,
    citations: [],
    inlineAttachmentIds: [],
    fileChangeFingerprints: [],
  } as unknown as TranscriptSummary;

  const REACTIONS: MessageReaction[] = [
    {
      id: "reaction-story",
      emoji: "🎉",
      member: { id: "member-ada", user: { id: "user-ada", firstName: "Ada", lastName: "L" } },
    },
    {
      id: "reaction-story-2",
      emoji: "👀",
      member: { id: "member-lin", user: { id: "user-lin", firstName: "Lin", lastName: "K" } },
    },
  ];

  const ATTACHMENTS: MessageAttachment[] = [
    {
      id: "attachment-story",
      position: 0,
      fileUpload: {
        id: "file-story-report",
        fileName: "quarterly-report.pdf",
        mimeType: "application/pdf",
        fileSize: 4 * 1024 * 1024,
        objectUrl: "conversations/story/quarterly-report.pdf",
      },
    },
  ];

  const TEXT_SEGMENT_ROWS = [
    { id: "segment-story", anchor: 2, kind: "text", part: { type: "text", text: ANSWER } },
  ];

  const runTextSegments = () => {
    if (textSegments === "error") return Promise.reject(new Error("The sync connection dropped"));
    if (textSegments === "empty") return Promise.resolve([]);
    if (textSegments === "populated") return Promise.resolve(TEXT_SEGMENT_ROWS);

    return new Promise((resolve) =>
      setTimeout(() => resolve(TEXT_SEGMENT_ROWS), COPY_SYNC_DELAY_MS),
    );
  };

  const message: AssistantMessageRow = $derived({
    id: MESSAGE_ID,
    message: {},
    createdAt: Date.now() - 60_000,
    reactions: reactions ? REACTIONS : [],
    attachments: attachments ? ATTACHMENTS : [],
    transcriptSummary: SUMMARY,
  });

  const row: AgentSegmentEventRow = $derived({
    id: "footer-story",
    sortPath: "01JAAAAAAAAAAAAAAAAAAAAAAA01JZZZZZZZZZZZZZZZZZZZZZZZ",
    parentId: "turn-story",
    assistantSegmentId: "footer-story",
    assistantSegment: {
      id: "footer-story",
      conversationId: "conversation-story",
      assistantMessageId: MESSAGE_ID,
      anchor: TRANSCRIPT_FOOTER_ANCHOR,
      kind: "footer",
      complete: true,
      firstStepIndex: 0,
      lastStepIndex: 0,
      part: null,
      summary: null,
      assistantMessage: source === "none" ? undefined : message,
    },
  });

  const FOREGROUND_WATCH = {
    partIndex: 3,
    stepIndex: 1,
    segmentAnchor: 3,
    hidden: false,
    part: {
      type: "tool-bash",
      toolCallId: "toolu_pr-checks",
      state: "input-available",
      input: { command: "gh pr checks 1948 --watch" },
    },
  } as const;

  const turn: TurnView = $derived({
    messageId: MESSAGE_ID,
    isLatest: true,
    turnActive: !settled,
    chainsActive: !settled,
    settled,
    continuesBelow,
    message: source === "roots" ? message : undefined,
    summary: source === "roots" ? SUMMARY : undefined,
    timing: undefined,
    startedAt: undefined,
    revealPending: false,
    streaming: !settled,
    citations: new Map(),
    inlineAttachmentIds: new Set(),
    attachments: source === "roots" && attachments ? ATTACHMENTS : [],
    liveItems: () =>
      waiting === "foreground"
        ? [
            {
              key: "foreground-watch",
              ...FOREGROUND_WATCH,
              preview: projectItemPreview(FOREGROUND_WATCH),
            },
          ]
        : [],
    openChainPatch: () => undefined,
    line: () => DEFAULT_WORKING_LINE,
  });

  const core = $derived({
    conversationId: "conversation-story",
    reactionsEnabled: true,
    feedbackApi: { clear: () => Promise.resolve(), set: () => Promise.resolve() },
    turnRewrite: { regenerate: () => undefined },
    turns: {
      lastAssistantMessageId: MESSAGE_ID,
      tailRows: scenarioTailRows(waiting, MESSAGE_ID),
    },
    turnPhase: settled ? "settled" : "working",
    turnSettled: settled,
    latestTurnCompacted: false,
    capabilities: AGENT_CAPABILITIES.reintersect,
    canWrite: !readOnly,
    generation: { stop: () => Promise.resolve() },
  } as unknown as ConversationCore);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {
      preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }),
      run: runTextSegments,
    },
    destroyView: () => undefined,
    materialize: () => ({
      current: undefined,
      details: UNKNOWN,
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutate: () => ({ client: Promise.resolve(), server: Promise.resolve() }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-[18rem] bg-background py-10 text-foreground">
      <div class="mx-auto w-full max-w-3xl px-0 md:px-6">
        <p class="whitespace-pre-line text-sm leading-relaxed">{ANSWER}</p>
      </div>

      {#if waiting === "none"}
        <TurnFooterRow {core} {turn} {row} {compact} {continuesBelow} />
      {:else}
        <ActivityStoryProvider tasks={scenarioTasks(waiting, MESSAGE_ID)} turnLive={!settled}>
          <TurnFooterRow {core} {turn} {row} {compact} {continuesBelow} />
        </ActivityStoryProvider>
      {/if}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
