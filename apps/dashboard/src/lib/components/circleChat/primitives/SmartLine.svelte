<script module lang="ts">
  export type SmartLineSize = "row" | "pane" | "card";

  const SIZE_CLASS: Record<SmartLineSize, string> = {
    row: "text-[13px] leading-5",
    pane: "text-[13px] leading-5",
    card: "text-xs leading-4",
  };
</script>

<script lang="ts">
  import type { CitedMessage } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Shimmer } from "@reintersect/ui";
  import { prefersReducedMotion } from "svelte/motion";
  import MachineText from "./MachineText.svelte";
  import StatusWhy from "./StatusWhy.svelte";

  interface Props {
    text: string | null;
    why?: CitedMessage | null;
    size?: SmartLineSize;
    pending?: boolean;
    reducedMotion?: boolean;
    open?: boolean;
    class?: string;
    onjump?: (messageId: string) => void;
  }

  let {
    text,
    why = null,
    size = "row",
    pending = false,
    reducedMotion,
    open = $bindable(false),
    class: className,
    onjump,
  }: Props = $props();

  const line = $derived(text?.trim() ?? "");
  const wrap = $derived(size !== "row");
  const still = $derived(reducedMotion ?? prefersReducedMotion.current);
</script>

{#snippet body()}
  <MachineText {wrap} class={cn(SIZE_CLASS[size], className)}>
    <span class={size === "card" ? "line-clamp-2" : undefined} data-smart-line-text="">{line}</span>
  </MachineText>
{/snippet}

{#if line.length > 0}
  {#if why === null}
    {@render body()}
  {:else}
    <StatusWhy bind:open label={m.circle_chat_smart_line_why_label()} cited={why} {onjump}>
      {#snippet trigger(triggerProps)}
        <button
          {...triggerProps}
          type="button"
          class="flex min-w-0 max-w-full rounded-sm text-left transition-colors [&:hover_[data-machine-text]]:text-foreground/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-smart-line=""
        >
          {@render body()}
        </button>
      {/snippet}
    </StatusWhy>
  {/if}
{:else if pending}
  <Shimmer
    as="span"
    phase="global"
    active={!still}
    class={cn("block min-w-0 truncate text-muted-foreground", SIZE_CLASS[size], className)}
    data-smart-line-pending=""
  >
    {m.circle_chat_smart_line_pending()}
  </Shimmer>
{/if}
