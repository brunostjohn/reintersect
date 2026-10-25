<script lang="ts">
  import type { CallRoomProps } from "$lib/components/replica/types";
  import { clamp01, EASE_OUT } from "$lib/components/replica/base/motion";
  import { TARGETS } from "$lib/components/replica/targets";
  import CallPanel from "./CallPanel.svelte";
  import CallStage from "./CallStage.svelte";
  import { PANEL_WIDTH_PX } from "./stage";

  const { stage, panel, compact }: CallRoomProps = $props();

  const docked = $derived(compact ? null : panel);
  const open = $derived(docked ? EASE_OUT(clamp01(docked.progress)) : 0);
</script>

<div
  class={[
    "relative flex size-full min-h-0 bg-background text-foreground",
    compact ? "flex-none" : "flex-1",
  ]}
  style:height={compact ? "var(--scene-viewport-height)" : undefined}
  data-demo={TARGETS.callRoom}
>
  <div class="relative min-w-0 flex-1">
    <CallStage {stage} panelOpen={docked !== null} {compact} />
  </div>

  {#if docked}
    <span class="w-px shrink-0 bg-border/70" style:opacity={open} aria-hidden="true"></span>

    <div
      class={["relative min-w-0 shrink-0 bg-background", open < 1 && "overflow-hidden"]}
      style:width="{PANEL_WIDTH_PX * open}px"
      data-call-panel-pane=""
    >
      <div class="absolute inset-y-0 left-0 flex" style:width="{PANEL_WIDTH_PX}px">
        <CallPanel panel={docked} {stage} />
      </div>
    </div>
  {/if}
</div>
