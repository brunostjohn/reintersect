<script module lang="ts">
  const BUTTON_CLASS =
    "h-6 gap-1 rounded-full px-2.5 text-[13px] font-normal [@media(pointer:coarse)]:h-8 [@media(pointer:coarse)]:px-3";

  const BAR_GAP_PX = 4;
</script>

<script lang="ts">
  import type { StoryRunBarView } from "./runBarState";
  import type { StoryRunBarPosition } from "./storyRunBarLayout";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    view: StoryRunBarView;
    position: StoryRunBarPosition;
    agent: string;
  }

  const { view, position, agent }: Props = $props();

  const undo = useZeroMutation(() => ({
    mutator: mutators.stories.undoRun,
    errorMessage: m.stories_document_run_undo_failed(),
  }));
  const retry = useZeroMutation(() => ({
    mutator: mutators.stories.retryRun,
    errorMessage: m.stories_document_run_retry_failed(),
  }));

  const enter = $derived({ duration: prefersReducedMotion.current ? 0 : 150 });
  const exit = $derived({ duration: prefersReducedMotion.current ? 0 : 100 });
</script>

{#snippet tryAgainButton()}
  <Button
    variant="ghost"
    size="sm"
    class={BUTTON_CLASS}
    onclick={() => void retry.mutate({ runId: view.runId, newRunId: createId() })}
  >
    <RotateCcw aria-hidden="true" />
    {m.common_actions_try_again()}
  </Button>
{/snippet}

<div
  class="pointer-events-auto absolute flex h-8 -translate-x-full -translate-y-full items-center gap-0.5 whitespace-nowrap rounded-full border border-border/70 bg-background px-1 text-foreground shadow-md [@media(pointer:coarse)]:h-10"
  style:top="{position.top - BAR_GAP_PX}px"
  style:left="{position.left}px"
  data-story-run-bar={view.kind}
  in:fade={enter}
  out:fade={exit}
>
  {#if view.kind === "actions"}
    <div
      class="flex items-center gap-0.5"
      role="toolbar"
      aria-label={m.stories_document_run_toolbar({ agent })}
    >
      <Button
        variant="ghost"
        size="sm"
        class={BUTTON_CLASS}
        onclick={() => void undo.mutate({ runId: view.runId })}
      >
        <Undo2 aria-hidden="true" />
        {m.common_actions_undo()}
      </Button>
      {@render tryAgainButton()}
    </div>
  {:else if view.kind === "conflict"}
    <p class="m-0 px-2.5 text-[13px] leading-5 text-muted-foreground" role="status">
      {m.stories_document_run_undo_conflict()}
    </p>
  {:else}
    <p
      class={cn(
        "m-0 pl-2.5 text-[13px] leading-5 text-muted-foreground",
        view.kind === "refused" && "pr-2.5",
      )}
      role="status"
    >
      {m.stories_document_run_failed()}
    </p>
    {#if view.kind === "failed"}
      {@render tryAgainButton()}
    {/if}
  {/if}
</div>
