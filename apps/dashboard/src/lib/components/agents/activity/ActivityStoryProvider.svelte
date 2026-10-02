<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ActivityNavigation, ConversationTask } from "./types";
  import { untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { provideActivityNavigation } from "./activityNavigation";
  import { provideConversationActivity } from "./conversationActivity.svelte";
  import { FIXTURE_CONVERSATION_ID } from "./taskFixtures";

  type StoryTasks = "loading" | "error" | ReadonlyArray<ConversationTask>;

  interface Props {
    tasks?: StoryTasks;
    turnLive?: boolean;
    navigation?: ActivityNavigation;
    children: Snippet;
  }

  const { tasks = [], turnLive = true, navigation, children }: Props = $props();

  const tasksView = (state: StoryTasks) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: state, details: COMPLETE };
  };

  const runningView = (state: StoryTasks) =>
    tasksView(
      state === "loading" || state === "error"
        ? state
        : state.filter((task) => task.state === "Running"),
    );

  setStoryZero((queryName) => {
    if (queryName === "ai.conversationTasks") return tasksView(tasks);
    if (queryName === "ai.conversationRunningTasks") return runningView(tasks);

    return { current: [], details: COMPLETE };
  });
  provideConversationActivity(() => ({
    conversationId: FIXTURE_CONVERSATION_ID,
    turnLive,
  }));

  const initialNavigation = untrack(() => navigation);

  if (initialNavigation) provideActivityNavigation(initialNavigation);
</script>

{@render children()}
