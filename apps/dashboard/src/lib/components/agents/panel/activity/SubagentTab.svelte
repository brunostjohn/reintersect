<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { queries } from "@reintersect/zero";
  import { useConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { isTaskPhaseOngoing, taskPhase } from "$lib/components/agents/activity/conversationTasks";
  import TaskElapsed from "$lib/components/agents/activity/TaskElapsed.svelte";
  import { AgentMessageList } from "$lib/components/agents/conversation";
  import { provideConversationDisclosure } from "$lib/components/agents/disclosure";
  import HarnessStepError from "$lib/components/agents/harness/HarnessStepError.svelte";
  import { isHarnessConversation } from "$lib/components/agents/harness/harnessItems";
  import { clearComposerSendContext } from "$lib/components/agents/mdx/composerSendContext";
  import { usePanelTabFocus } from "$lib/components/agents/panel/panelTabFocus.svelte";
  import TerminalTabEmptyState from "$lib/components/agents/panel/terminal/TerminalTabEmptyState.svelte";
  import { PopInLine } from "$lib/components/teams/postView/agentRuns";
  import { useZeroQuery } from "$lib/components/zero";
  import { provideActivitySource } from "./activityNavigator";
  import { taskLatestLine, taskPhaseLabel } from "./activityRows";
  import { SubagentConversationCore } from "./subagentConversationCore.svelte";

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
  }

  const {
    tab,
    conversationId: viewedConversationId,
    conversationType,
    active,
    focusSignal = 0,
    claimFocus = () => false,
  }: Props = $props();

  const activity = useConversationActivity();

  provideActivitySource("activity");

  const LIST_END_INSET_PX = 24;

  const conversationId = $derived(tab.conversationId ?? viewedConversationId);
  const taskQuery = useZeroQuery(() =>
    conversationId === undefined || tab.targetId === null
      ? undefined
      : queries.ai.conversationTask({ conversationId, taskId: tab.targetId }),
  );
  const task = $derived(taskQuery.current);
  const phase = $derived(
    task === undefined ? undefined : taskPhase({ task, turnLive: activity?.turnLive ?? false }),
  );
  const running = $derived(phase !== undefined && isTaskPhaseOngoing(phase));
  const live = $derived(phase === "running");
  const title = $derived(task?.description.trim() || tab.title);
  const latest = $derived(
    task !== undefined && phase !== undefined && running ? taskLatestLine(task, phase) : "",
  );
  const failure = $derived(task?.state === "Failed" ? (task.summary?.trim() ?? "") : "");
  const subagentConversationId = $derived(task?.subagentConversationId ?? undefined);
  const harness = $derived(isHarnessConversation(conversationType));

  const core = new SubagentConversationCore({
    conversationId: () => subagentConversationId,
    conversationType: () => conversationType,
    running: () => live,
  });

  provideConversationDisclosure(() => subagentConversationId);
  clearComposerSendContext();

  const missing = $derived(tab.targetId === null || (taskQuery.complete && task === undefined));
  const missingView = {
    title: m.agents_panel_subagent_missing_title(),
    body: m.agents_panel_subagent_missing_body(),
  };

  let root = $state<HTMLElement | null>(null);
  let heading = $state<HTMLElement | null>(null);
  let scroller = $state<HTMLElement | null>(null);

  usePanelTabFocus({
    active: () => active,
    focusSignal: () => focusSignal,
    claimFocus: () => claimFocus(),
    focus: () => (heading ?? root)?.focus({ preventScroll: true }),
  });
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

        {#if failure}
          <div class="mt-2 max-h-32 overflow-y-auto overscroll-contain">
            <HarnessStepError text={failure} />
          </div>
        {/if}
      </header>

      <section
        bind:this={scroller}
        aria-label={m.agents_panel_subagent_transcript_label()}
        aria-busy={live}
        class="relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pt-2 [--agent-row-inset:0px]"
        data-subagent-transcript
      >
        {#if subagentConversationId !== undefined}
          {#if harness}
            <AgentMessageList
              {core}
              {scroller}
              endInset={LIST_END_INSET_PX}
              permalinks={false}
              messageActions={false}
            />
          {/if}
        {:else if task !== undefined && !running}
          <p class="text-muted-foreground mt-4 text-[13px]" data-subagent-empty>
            {m.agents_panel_subagent_empty()}
          </p>
        {/if}
      </section>
    </div>
  {/if}
</div>
