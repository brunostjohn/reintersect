<script lang="ts">
  import type {
    TranscriptSegmentRowKind,
    TranscriptSummary,
  } from "@reintersect/database/agentTranscript";
  import type {
    AgentEventRow,
    AssistantMessageRow,
    MessageReaction,
  } from "$lib/components/agents/model";
  import type { ConversationCore } from "./conversationCore.svelte";
  import { TRANSCRIPT_FOOTER_ANCHOR } from "@reintersect/database/agentTranscript";
  import { COMPACTION_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";
  import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { agentEventKey } from "$lib/components/agents/model";
  import AgentRow from "$lib/components/agents/rows/AgentRow.svelte";
  import { storyTurn } from "$lib/components/agents/rows/segmentRowStoryFixtures";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  interface Props {
    split?: boolean;
    streaming?: boolean;
  }

  interface SegmentOptions {
    messageId: string;
    parentId: string;
    anchor: number;
    kind: TranscriptSegmentRowKind;
    part?: unknown;
  }

  interface ReplyOptions {
    messageId: string;
    eventId: string;
    sortPath: string;
    createdAt: number;
    text: string;
    state: "streaming" | "done";
    reactions?: readonly MessageReaction[];
  }

  const { split = true, streaming = false }: Props = $props();

  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };

  const CONVERSATION_ID = "conversation-story";
  const FIRST_ID = "reply-first-half";
  const SECOND_ID = "reply-second-half";
  const STREAMED_CHARS = 96;
  const NOW_MS = Date.now();

  const FIRST_TEXT = `I traced the override order before changing anything. The bundled stylesheet
paints the viewport black, the inline style on the scrollable element wins over it, and the host div
inherits whatever card it lands in. Three layers, and only one of them is mine to set.`;

  const SECOND_TEXT = `Here is what changed:

1. The vendored viewport is transparent now.
2. The inline background is overridden with an author-important rule.
3. \`theme.background\` stays set, because selection blending reads it.

The terminal now takes the surface of the card it sits in, and selection still reads in both themes.`;

  const REACTIONS: MessageReaction[] = [
    {
      id: "reaction-story",
      emoji: "🎉",
      member: { id: "member-ada", user: { id: "user-ada", firstName: "Ada", lastName: "L" } },
    },
  ];

  const segmentRow = ({ messageId, parentId, anchor, kind, part = null }: SegmentOptions) =>
    ({
      id: `${messageId}-${anchor}`,
      sortPath: `${parentId}/${anchor}`,
      parentId,
      assistantSegmentId: `${messageId}-${anchor}`,
      assistantSegment: {
        id: `${messageId}-${anchor}`,
        conversationId: CONVERSATION_ID,
        assistantMessageId: messageId,
        anchor,
        kind,
        complete: true,
        firstStepIndex: 0,
        lastStepIndex: 0,
        part,
        summary: null,
      },
    }) satisfies AgentEventRow;

  const reply = ({
    messageId,
    eventId,
    sortPath,
    createdAt,
    text,
    state,
    reactions,
  }: ReplyOptions) => {
    const summary = {
      partCount: 1,
      stepCount: 1,
      lastSegment: {
        anchor: 0,
        kind: "text",
        complete: true,
        firstStepIndex: 0,
        lastStepIndex: 0,
        summary: null,
      },
      chainCount: 0,
      lastText: text,
      pendingClientTools: [],
      outcome: null,
      latestProgress: null,
      latestActivity: null,
      citations: [],
      inlineAttachmentIds: [],
      fileChangeFingerprints: [],
    } as unknown as TranscriptSummary;
    const message: AssistantMessageRow = {
      id: messageId,
      message: {},
      createdAt,
      reactions: reactions ?? [],
      attachments: [],
      transcriptSummary: summary,
    };

    return {
      message,
      summary,
      rows: [
        { id: eventId, sortPath, parentId: null, assistantMessage: message },
        segmentRow({
          messageId,
          parentId: eventId,
          anchor: 0,
          kind: "text",
          part: { type: "text", state, text },
        }),
        segmentRow({
          messageId,
          parentId: eventId,
          anchor: TRANSCRIPT_FOOTER_ANCHOR,
          kind: "footer",
        }),
      ] satisfies AgentEventRow[],
    };
  };

  const COMPACTION: AgentEventRow = {
    id: "event-compaction",
    sortPath: "03",
    systemEvent: {
      id: "system-compaction",
      kind: COMPACTION_SYSTEM_EVENT_KIND,
      actorId: null,
      createdAt: NOW_MS - 80_000,
      updatedAt: NOW_MS - 80_000,
      data: { status: "done", summary: "Terminal theming, first half.", durationMs: 5400 },
    },
  };

  const first = reply({
    messageId: FIRST_ID,
    eventId: "event-first-half",
    sortPath: "02",
    createdAt: NOW_MS - 120_000,
    text: FIRST_TEXT,
    state: "done",
  });

  const second = $derived(
    reply({
      messageId: SECOND_ID,
      eventId: "event-second-half",
      sortPath: "04",
      createdAt: NOW_MS - 40_000,
      text: streaming ? SECOND_TEXT.slice(0, STREAMED_CHARS) : SECOND_TEXT,
      state: streaming ? "streaming" : "done",
      reactions: split ? REACTIONS : undefined,
    }),
  );

  const rows = $derived(split ? [...first.rows, COMPACTION, ...second.rows] : second.rows);

  const turns = $derived(
    new Map([
      [
        FIRST_ID,
        storyTurn({
          messageId: FIRST_ID,
          isLatest: false,
          continuesBelow: true,
          message: first.message,
          summary: first.summary,
        }),
      ],
      [
        SECOND_ID,
        storyTurn({
          messageId: SECOND_ID,
          turnActive: streaming,
          chainsActive: streaming,
          settled: !streaming,
          streaming,
          message: second.message,
          summary: second.summary,
        }),
      ],
    ]),
  );

  const core = $derived({
    conversationId: CONVERSATION_ID,
    turnPhase: streaming ? "working" : "settled",
    turns: {
      lastAssistantMessageId: SECOND_ID,
      isAwaitingUser: false,
      view: (messageId: string) => turns.get(messageId) ?? storyTurn({ messageId }),
    },
    turnSettled: !streaming,
    isCompactionPending: false,
    latestTurnCompacted: split,
    reactionsEnabled: true,
    feedbackApi: { clear: () => Promise.resolve(), set: () => Promise.resolve() },
    turnRewrite: { regenerate: () => undefined, retryReply: () => undefined },
    conversationType: "reintersect",
    agentLocked: true,
    capabilities: AGENT_CAPABILITIES.reintersect,
  } as unknown as ConversationCore);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {
      preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }),
      run: () => Promise.resolve([]),
    },
    destroyView: () => undefined,
    materialize: () => ({
      current: [],
      details: COMPLETE,
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutate: () => ({ client: Promise.resolve(), server: Promise.resolve() }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-screen bg-background py-10 text-foreground">
      {#each rows as event, index (agentEventKey(event))}
        <AgentRow
          {core}
          {event}
          nextEvent={rows[index + 1]}
          controller={undefined}
          permalinkID={null}
          nowMs={NOW_MS}
        />
      {/each}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
