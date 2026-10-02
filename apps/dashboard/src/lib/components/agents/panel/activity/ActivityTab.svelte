<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { ActivitySection, ActivityTabPanel, ActivityTransports } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { watch } from "runed";
  import { tick } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { useConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { agentKindName } from "$lib/components/agents/composer/agentKind";
  import PanelErrorState from "$lib/components/agents/panel/PanelErrorState.svelte";
  import { usePanelTabFocus } from "$lib/components/agents/panel/panelTabFocus.svelte";
  import TerminalTabEmptyState from "$lib/components/agents/panel/terminal/TerminalTabEmptyState.svelte";
  import ActivityTaskRow from "./ActivityTaskRow.svelte";
  import { useActivityNavigator } from "./activityNavigator";
  import { activityGroups, activityListItems, activityRowAction } from "./activityRows";
  import { LIVE_ACTIVITY_TRANSPORTS } from "./taskChunkConnection";

  interface Props {
    panel: ActivityTabPanel;
    conversationType: ConversationType;
    active: boolean;
    focusSignal?: number;
    claimFocus?: () => boolean;
    transports?: ActivityTransports;
  }

  const {
    panel,
    conversationType,
    active,
    focusSignal = 0,
    claimFocus = () => false,
    transports = LIVE_ACTIVITY_TRANSPORTS,
  }: Props = $props();

  const activity = useConversationActivity();
  const activityNavigator = useActivityNavigator();

  const SECTION_TITLES: Readonly<Record<ActivitySection, () => string>> = {
    running: () => m.agents_panel_activity_running_heading(),
    finished: () => m.agents_panel_activity_finished_heading(),
  };

  const expanded = new SvelteSet<string>();

  let root = $state<HTMLElement | null>(null);
  let list = $state<HTMLElement | null>(null);

  const tasks = $derived(activity?.tasks ?? []);
  const items = $derived(activityListItems(activityGroups(tasks)));
  const view = $derived.by(() => {
    if (activity === undefined) return "hidden";
    if (tasks.length > 0) return "list";
    if (activity.failed) return "failed";
    if (activity.loading) return "loading";

    return "empty";
  });
  const emptyView = $derived({
    title: m.agents_panel_activity_empty_title(),
    body:
      conversationType === "reintersect"
        ? m.agents_panel_activity_empty_body_commands({ agent: agentKindName(conversationType) })
        : m.agents_panel_activity_empty_body_subagents({ agent: agentKindName(conversationType) }),
  });
  const focusedTask = $derived(
    panel.activityFocus === undefined ? undefined : activity?.byId(panel.activityFocus.taskId),
  );

  usePanelTabFocus({
    active: () => active,
    focusSignal: () => focusSignal,
    claimFocus: () => claimFocus(),
    focus: () => (list ?? root)?.focus({ preventScroll: true }),
  });

  watch(
    () => focusedTask,
    (task) => {
      const focus = panel.activityFocus;

      if (task === undefined || focus === undefined) return;
      if (activityRowAction(task) === "toggleOutput") expanded.add(task.id);

      panel.consumeActivityFocus(focus.nonce);
      void tick().then(() =>
        list
          ?.querySelector(`[data-activity-task="${task.id}"]`)
          ?.scrollIntoView({ block: "nearest" }),
      );
    },
  );

  const toggleOutput = (taskId: string) => {
    if (expanded.has(taskId)) expanded.delete(taskId);
    else expanded.add(taskId);
  };
</script>

<div bind:this={root} tabindex="-1" class="h-full outline-none">
  {#if view === "failed"}
    <PanelErrorState
      message={m.agents_panel_activity_load_failed()}
      onRetry={() => activity?.retry()}
    />
  {:else if view === "empty"}
    <TerminalTabEmptyState view={emptyView} />
  {:else if view === "list"}
    <section
      bind:this={list}
      tabindex="-1"
      aria-label={m.agents_panel_activity_list_label()}
      class="h-full overflow-y-auto overscroll-contain outline-none"
      data-activity-tab
    >
      <div class="mx-auto flex w-full max-w-2xl flex-col px-2 py-3">
        {#each items as item (item.key)}
          {#if item.type === "heading"}
            <h3
              class="text-muted-foreground flex items-baseline gap-1.5 px-2 pt-4 pb-1 text-xs font-medium first:pt-0"
              data-activity-section={item.section}
            >
              {SECTION_TITLES[item.section]()}
              <span class="text-muted-foreground/60 tabular-nums">{item.count}</span>
            </h3>
          {:else}
            <ActivityTaskRow
              task={item.task}
              turnLive={activity?.turnLive ?? false}
              expanded={expanded.has(item.task.id)}
              {active}
              {transports}
              onOpenSubagent={(taskId) => activityNavigator?.openSubagent(taskId, "activity")}
              onToggleOutput={toggleOutput}
              onAttachTerminal={(taskId) => activityNavigator?.attachTerminal(taskId)}
            />
          {/if}
        {/each}
      </div>
    </section>
  {/if}
</div>
