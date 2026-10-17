<script module lang="ts">
  const LANE_START_PX = 3;
  const LANE_STEP_PX = 4;

  const laneLeft = (lane: number) => LANE_START_PX + lane * LANE_STEP_PX;
</script>

<script lang="ts">
  import type { RowRail } from "./chatStructure";
  import { cn } from "@reintersect/ui/utils";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface Props {
    rail: RowRail;
    head: number;
  }

  const { rail, head }: Props = $props();

  const interaction = useChatInteraction();

  const lit = (conversationId: string) =>
    interaction.focusing && interaction.emphasis(conversationId) === "full";

  const lineClass = (conversationId: string) =>
    cn(
      "absolute w-px transition-[background-color,opacity] duration-200 motion-reduce:transition-none",
      lit(conversationId) ? "bg-foreground/45" : "bg-border",
      interaction.emphasis(conversationId) === "full" ? "opacity-100" : "opacity-40",
    );
</script>

<span
  aria-hidden="true"
  class="pointer-events-none absolute inset-y-0 left-0 w-4"
  data-chat-rail=""
>
  {#each rail.through as line (line.lane)}
    <span
      class={cn(lineClass(line.conversationId), "inset-y-0")}
      style:left="{laneLeft(line.lane)}px"
    ></span>
  {/each}

  {#if rail.stop}
    {@const stop = rail.stop}

    {#if !(stop.starts && stop.ends)}
      <span
        class={lineClass(stop.conversationId)}
        style:left="{laneLeft(stop.lane)}px"
        style:top={stop.starts ? `${head}px` : "0px"}
        style:bottom={stop.ends ? `calc(100% - ${head}px)` : "0px"}
      ></span>
    {/if}

    <span
      class={cn(
        "absolute size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-[background-color,opacity] duration-200 motion-reduce:transition-none",
        lit(stop.conversationId) ? "bg-foreground" : "bg-muted-foreground/60",
        interaction.emphasis(stop.conversationId) === "full" ? "opacity-100" : "opacity-40",
      )}
      style:left="{laneLeft(stop.lane) + 0.5}px"
      style:top="{head}px"
      data-chat-rail-stop={stop.conversationId}
    ></span>
  {/if}
</span>
