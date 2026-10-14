<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import ChatStoryRows from "./ChatStoryRows.svelte";
  import { hintsArrived } from "./hintScenarioFixtures";

  interface Props {
    theme?: StoryTheme;
    delayMs?: number;
  }

  const { theme, delayMs = 1600 }: Props = $props();

  let arrived = $state(false);
  let round = $state(0);

  const story = $derived(hintsArrived(arrived));

  $effect(() => {
    void round;
    arrived = false;

    const timer = setTimeout(() => (arrived = true), delayMs);

    return () => clearTimeout(timer);
  });
</script>

<ChatStoryProvider {theme} width="main">
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-3 pb-6" data-chat-hint-arrival="">
    <button
      type="button"
      class="mx-4 h-8 w-fit rounded-md border border-border px-3 text-[13px] font-medium transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onclick={() => (round += 1)}
    >
      Replay the hint
    </button>

    <div class="flex flex-col">
      <ChatStoryRows rows={story.rows} starts={story.starts} />
    </div>
  </div>
</ChatStoryProvider>
