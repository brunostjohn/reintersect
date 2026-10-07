<script lang="ts">
  import type { ConversationTask } from "$lib/components/agents/activity/types";
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { ActivityPanel, ActivityTabPanel } from "./types.ts";
  import { cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import { FIXTURE_CONVERSATION_ID } from "$lib/components/agents/activity/taskFixtures";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import ActivityTab from "./ActivityTab.svelte";
  import { ActivityNavigator, provideActivityNavigator } from "./activityNavigator";
  import {
    ACTIVITY_OUTPUT_SCRIPTS,
    CLAUDE_CODE_TASKS,
    MANY_TASKS,
    MONITOR_TASKS,
    REINTERSECT_TASKS,
    storyCommandRow,
  } from "./activityStoryFixtures";
  import { fakeActivityTransports } from "./fakeTaskChunkTransport";

  type Scenario =
    | "empty"
    | "claudeCode"
    | "reintersect"
    | "many"
    | "monitors"
    | "failed"
    | "loading";

  interface Props {
    scenario?: Scenario;
    expandedTaskId?: string;
    phone?: boolean;
  }

  const { scenario = "claudeCode", expandedTaskId, phone = false }: Props = $props();

  const TASKS: Readonly<Record<Scenario, ReadonlyArray<ConversationTask>>> = {
    empty: [],
    claudeCode: CLAUDE_CODE_TASKS,
    reintersect: REINTERSECT_TASKS,
    many: MANY_TASKS,
    monitors: MONITOR_TASKS,
    failed: [],
    loading: [],
  };

  const initial = untrack(() => ({ scenario, expandedTaskId }));

  const tasksView = (): StoryZeroView => {
    if (initial.scenario === "loading") return { current: [], details: UNKNOWN };
    if (initial.scenario === "failed") return { current: [], details: ERRORED };

    return { current: TASKS[initial.scenario], details: COMPLETE };
  };

  const commandView = (args: unknown): StoryZeroView => ({
    current: storyCommandRow((args as { commandId: string }).commandId, "Running"),
    details: COMPLETE,
  });

  setIsPhoneContext();
  setStoryZero((queryName, args) => {
    if (queryName === "ai.conversationTasks") return tasksView();
    if (queryName === "ai.codingCommand") return commandView(args);

    return { current: undefined, details: UNKNOWN };
  });

  const activity = provideConversationActivity(() => ({
    conversationId: FIXTURE_CONVERSATION_ID,
    turnLive: true,
  }));

  let activityFocus = $state<ActivityTabPanel["activityFocus"]>(
    initial.expandedTaskId === undefined ? undefined : { taskId: initial.expandedTaskId, nonce: 1 },
  );

  const panel: ActivityPanel & ActivityTabPanel = {
    get activityFocus() {
      return activityFocus;
    },
    consumeActivityFocus: () => {
      activityFocus = undefined;
    },
    openActivity: () => undefined,
    openSubagent: () => undefined,
    openCommandTerminal: () => undefined,
  };

  provideActivityNavigator(
    new ActivityNavigator({
      panel,
      task: (taskId) => activity.byId(taskId),
      enabled: () => true,
    }),
  );

  const transports = fakeActivityTransports(ACTIVITY_OUTPUT_SCRIPTS);
</script>

<Tooltip.Provider>
  <div
    class={cn(
      "bg-background text-foreground relative border-l border-border/70",
      phone ? "h-[720px] w-[390px]" : "h-[560px] w-[420px]",
    )}
  >
    <ActivityTab
      {panel}
      conversationType={scenario === "reintersect" ? "reintersect" : "claudeCode"}
      active
      {transports}
    />
  </div>
</Tooltip.Provider>
