<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { Attachment } from "svelte/attachments";
  import type { ActivityTransports, TaskChunkStream, TaskPartChunk } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { onDestroy } from "svelte";
  import { useConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { isTaskPhaseOngoing, taskPhase } from "$lib/components/agents/activity/conversationTasks";
  import TaskElapsed from "$lib/components/agents/activity/TaskElapsed.svelte";
  import HarnessStepError from "$lib/components/agents/harness/HarnessStepError.svelte";
  import { isHarnessConversation } from "$lib/components/agents/harness/harnessItems";
  import { AgentMarkdown } from "$lib/components/agents/mdx";
  import { StepReveal } from "$lib/components/agents/motion";
  import PanelErrorState from "$lib/components/agents/panel/PanelErrorState.svelte";
  import { usePanelTabFocus } from "$lib/components/agents/panel/panelTabFocus.svelte";
  import TerminalTabEmptyState from "$lib/components/agents/panel/terminal/TerminalTabEmptyState.svelte";
  import ChainSegmentItems from "$lib/components/agents/rows/ChainSegmentItems.svelte";
  import { useChainClock } from "$lib/components/agents/rows/chainClock.svelte";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import { provideActivitySource } from "./activityNavigator";
  import { taskLatestLine, taskPhaseLabel } from "./activityRows";
  import { subagentTranscriptSegments } from "./subagentTranscript";
  import { LIVE_ACTIVITY_TRANSPORTS } from "./taskChunkConnection";
  import { TaskChunkFeed } from "./taskChunkFeed.svelte";

  interface SubagentTabRow {
    readonly title: string;
    readonly targetId: string | null;
    readonly conversationId?: string;
  }

  interface Props {
    tab: SubagentTabRow;
    conversationId: string | undefined;
    conversationType: ConversationType;
    active: boolean;
    focusSignal?: number;
    claimFocus?: () => boolean;
    transports?: ActivityTransports;
  }

  const {
    tab,
    conversationId: viewedConversationId,
    conversationType,
    active,
    focusSignal = 0,
    claimFocus = () => false,
    transports = LIVE_ACTIVITY_TRANSPORTS,
  }: Props = $props();

  const activity = useConversationActivity();

  provideActivitySource("activity");

  const STICK_SLACK_PX = 48;

  const conversationId = $derived(tab.conversationId ?? viewedConversationId);
  const task = $derived(tab.targetId === null ? undefined : activity?.byId(tab.targetId));
  const phase = $derived(
    task === undefined ? undefined : taskPhase({ task, turnLive: activity?.turnLive ?? false }),
  );
  const running = $derived(phase !== undefined && isTaskPhaseOngoing(phase));
  const title = $derived(task?.description.trim() || tab.title);
  const latest = $derived(
    task !== undefined && phase !== undefined && running ? taskLatestLine(task, phase) : "",
  );
  const failure = $derived(task?.state === "Failed" ? (task.summary?.trim() ?? "") : "");

  const feed = new TaskChunkFeed<TaskPartChunk>({
    stream: (): TaskChunkStream<TaskPartChunk> | undefined => {
      const taskId = tab.targetId;

      if (conversationId === undefined || taskId === null) return undefined;

      return {
        key: [conversationId, taskId].join(":"),
        transport: transports.parts({ conversationId, taskId }),
      };
    },
    live: () => active && phase === "running",
  });

  const segments = $derived(subagentTranscriptSegments(feed.chunks));
  const harness = $derived(
    isHarnessConversation(conversationType) ? { live: phase === undefined || running } : undefined,
  );
  const clock = useChainClock(() => ({
    running: phase === "running",
    timing: undefined,
    startedAt: task?.startedAt,
    firstStepIndex: 0,
    lastStepIndex: 0,
    recordedMs: undefined,
  }));

  const missing = $derived(tab.targetId === null || feed.missing);
  const missingView = {
    title: m.agents_panel_subagent_missing_title(),
    body: m.agents_panel_subagent_missing_body(),
  };

  let pinned = $state(true);
  let root = $state<HTMLElement | null>(null);
  let heading = $state<HTMLElement | null>(null);

  const measurePinned = (event: Event & { currentTarget: EventTarget & HTMLElement }) => {
    const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;

    if (clientHeight === 0) return;

    pinned = scrollHeight - scrollTop - clientHeight < STICK_SLACK_PX;
  };

  const followLatest: Attachment<HTMLElement> = (content) => {
    const viewport = content.parentElement;

    if (viewport === null) return;

    const stickToEnd = () => {
      if (pinned) viewport.scrollTop = viewport.scrollHeight;
    };
    const observer = new ResizeObserver(stickToEnd);

    observer.observe(viewport);
    observer.observe(content);

    return () => observer.disconnect();
  };

  usePanelTabFocus({
    active: () => active,
    focusSignal: () => focusSignal,
    claimFocus: () => claimFocus(),
    focus: () => (heading ?? root)?.focus({ preventScroll: true }),
  });

  onDestroy(() => feed.dispose());
</script>

<div bind:this={root} tabindex="-1" class="h-full outline-none">
  {#if missing}
    <TerminalTabEmptyState view={missingView} />
  {:else}
    <div class="flex h-full flex-col" data-subagent-tab>
      <header class="border-border/70 shrink-0 border-b px-4 py-3">
        <h2
          bind:this={heading}
          tabindex="-1"
          class="text-foreground truncate text-sm font-medium outline-none"
          {title}
          data-subagent-title
        >
          {title}
        </h2>

        {#if task !== undefined && phase !== undefined}
          <p class="mt-0.5 flex items-baseline gap-1.5 text-xs">
            <span
              class={cn(phase === "failed" ? "text-destructive" : "text-muted-foreground")}
              data-task-state={phase}
            >
              {taskPhaseLabel(phase)}
            </span>
            <TaskElapsed {task} {phase} />
          </p>
        {/if}

        {#if latest}
          <span
            class="text-muted-foreground mt-1 block min-w-0 text-xs leading-5"
            data-task-activity
          >
            <PopInLine text={latest} changeKey={latest} class="leading-5" />
          </span>
        {/if}
      </header>

      {#if feed.failed}
        <div class="min-h-0 flex-1">
          <PanelErrorState
            message={m.agents_panel_subagent_load_failed()}
            onRetry={() => feed.retry()}
          />
        </div>
      {:else}
        <section
          aria-label={m.agents_panel_subagent_transcript_label()}
          aria-busy={running || !feed.loaded}
          class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6"
          onscroll={measurePinned}
          data-subagent-transcript
        >
          <div class="flow-root" {@attach followLatest}>
            {#each segments as segment (segment.key)}
              {#if segment.type === "text"}
                <div class="mt-3 first:mt-4">
                  <AgentMarkdown content={segment.text} />
                </div>
              {:else if conversationId !== undefined}
                {@const reveal = new StepReveal(true)}
                <div
                  class="mt-4 mb-2 motion-reduce:[&_.animate-chain-step-reveal]:animate-none"
                  data-subagent-steps
                >
                  <ChainSegmentItems
                    items={segment.items}
                    fullParts={segment.fullParts}
                    chainActive={phase === "running" && !segment.complete}
                    open
                    nowMs={clock.nowMs}
                    {conversationId}
                    {reveal}
                    {harness}
                  />
                </div>
              {/if}
            {/each}

            {#if failure}
              <div class="mt-4">
                <HarnessStepError text={failure} />
              </div>
            {/if}

            {#if feed.loaded && segments.length === 0 && !running && !failure}
              <p class="text-muted-foreground mt-4 text-[13px]" data-subagent-empty>
                {m.agents_panel_subagent_empty()}
              </p>
            {/if}
          </div>
        </section>
      {/if}
    </div>
  {/if}
</div>
