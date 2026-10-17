<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import { flushSync, tick, untrack } from "svelte";
  import { promoteStage, runJoinTransition, waitForStage } from "./joinTransition";

  interface Props {
    live: boolean;
    doorway: Snippet;
    stage: Snippet;
    onStage?: () => void;
    class?: string;
  }

  const { live, doorway, stage, onStage, class: className }: Props = $props();

  let shown = $state<"doorway" | "handoff" | "stage">(untrack(() => (live ? "stage" : "doorway")));
  let doorwayLayer = $state<HTMLElement>();
  let stageLayer = $state<HTMLElement>();

  const handOff = async (signal: AbortSignal) => {
    await tick();

    if (doorwayLayer === undefined || stageLayer === undefined) return;

    const layers = { doorway: doorwayLayer, stage: stageLayer, signal };
    const demote = promoteStage(stageLayer);

    await waitForStage(layers);

    if (!signal.aborted) {
      await runJoinTransition({ ...layers, swap: () => flushSync(() => (shown = "stage")) });
    }

    demote();
  };

  $effect(() => {
    if (!live) {
      shown = "doorway";
      return;
    }

    if (untrack(() => shown) !== "doorway") return;

    const controller = new AbortController();

    shown = "handoff";
    void handOff(controller.signal);

    return () => controller.abort();
  });

  $effect(() => {
    if (shown === "stage") onStage?.();
  });
</script>

<div class={cn("grid size-full min-h-0 grid-cols-1 grid-rows-1", className)}>
  {#if shown !== "stage"}
    <div bind:this={doorwayLayer} class="col-start-1 row-start-1 min-h-0 min-w-0">
      {@render doorway()}
    </div>
  {/if}

  {#if shown !== "doorway"}
    <div
      bind:this={stageLayer}
      class={cn(
        "z-10 col-start-1 row-start-1 min-h-0 min-w-0",
        shown === "handoff" && "pointer-events-none opacity-0",
      )}
      inert={shown === "handoff"}
    >
      {@render stage()}
    </div>
  {/if}
</div>
