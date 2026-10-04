<script lang="ts">
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import AgentMemoryScopeNote from "./AgentMemoryScopeNote.svelte";
  import {
    STORY_DISCONNECTED_CIRCLE,
    STORY_REINTERSECT_CIRCLE,
    STORY_SLACK_CIRCLE,
  } from "./connectStoryFixtures";

  interface Props {
    state?: "slack" | "reintersect" | "disconnected" | "loading" | "error" | "empty";
  }

  const { state = "slack" }: Props = $props();

  const circle = $derived.by(() => {
    if (state === "reintersect") return STORY_REINTERSECT_CIRCLE;
    if (state === "disconnected") return STORY_DISCONNECTED_CIRCLE;

    return STORY_SLACK_CIRCLE;
  });

  const connectionView = () => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (state === "empty") return { current: undefined, details: COMPLETE };

    return { current: circle.connectPeer, details: COMPLETE };
  };

  setStoryZero((queryName) =>
    queryName === "connect.forCircle"
      ? connectionView()
      : { current: undefined, details: COMPLETE },
  );
</script>

<div class="flex w-[480px] flex-col gap-1.5 bg-background p-4 text-foreground">
  <AgentMemoryScopeNote teamId={circle.id} />
  <div class="h-11 rounded-lg border border-border" aria-hidden="true"></div>
</div>
