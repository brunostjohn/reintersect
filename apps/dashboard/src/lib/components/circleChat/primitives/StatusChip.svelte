<script module lang="ts">
  import { QUALIFIER_CHIP_CLASS } from "@reintersect/connect-svelte/metaChip";

  export type StatusChipSize = "line" | "row" | "card";

  const SIZE_CLASS: Record<StatusChipSize, string> = {
    line: "gap-1 rounded-sm text-xs leading-4",
    row: "gap-1.5 rounded-sm text-[13px] leading-5",
    card: `${QUALIFIER_CHIP_CLASS} h-5 max-w-full pl-1.5 pr-2 leading-4`,
  };

  const GLYPH_CLASS: Record<StatusChipSize, string> = {
    line: "size-3",
    row: "size-3.5",
    card: "size-3",
  };
</script>

<script lang="ts">
  import type { StatusChip as StatusChipModel } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, mergeProps } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { tick } from "svelte";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import StatusWhy from "./StatusWhy.svelte";
  import { showsStatus, statusChipLabel, waitsOnExternalFirst } from "./statusLabel";
  import { StatusWhyEngagement } from "./statusWhyEngagement.svelte";

  interface Props {
    status: StatusChipModel;
    size?: StatusChipSize;
    open?: boolean;
    live?: boolean;
    labelClass?: string;
    class?: string;
    onjump?: (messageId: string) => void;
  }

  let {
    status,
    size = "row",
    open = $bindable(false),
    live = true,
    labelClass,
    class: className,
    onjump,
  }: Props = $props();

  let chipElement = $state<HTMLButtonElement | null>(null);

  const engagement = new StatusWhyEngagement({
    open: () => {
      open = true;
    },
    trigger: () => chipElement,
  });

  const shown = $derived(showsStatus(status));
  const label = $derived(statusChipLabel(status));
  const external = $derived(waitsOnExternalFirst(status));
  const probable = $derived(
    external && Option.exists(Array.head(status.waitingOn), (author) => author.probable === true),
  );
  const personSet = $derived(status.setBy.kind === "person");

  const openWhy = (event: MouseEvent) => {
    const refocus = event.currentTarget === document.activeElement;

    engagement.engage();
    open = true;
    if (!refocus) return;

    void tick().then(() => chipElement?.focus());
  };
</script>

{#snippet chip(triggerProps: Record<string, unknown>)}
  <button
    {...mergeProps(triggerProps, { onpointerleave: engagement.hoverOut })}
    bind:this={chipElement}
    type="button"
    class={cn(
      "inline-flex min-w-0 items-center whitespace-nowrap transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      SIZE_CLASS[size],
      personSet ? "text-foreground/80" : "text-muted-foreground",
      className,
    )}
    data-status-chip=""
    data-phase={status.phase}
    data-set-by={status.setBy.kind}
  >
    <StatusIcon phase={status.phase} icon={status.icon} class={GLYPH_CLASS[size]} />
    <span class={cn("min-w-0 truncate", labelClass)}>{label}</span>
    {#if external}
      <span class="shrink-0 text-muted-foreground" data-status-external="">
        {m.people_external_mark()}
      </span>
    {/if}
    {#if probable}
      <span class="shrink-0 text-muted-foreground" data-status-probable="">
        {m.people_probably_mark()}
      </span>
    {/if}
  </button>
{/snippet}

{#if shown}
  {#if open || engagement.engaged}
    <StatusWhy
      bind:open
      {live}
      label={m.circle_chat_status_why_label()}
      cited={status.why}
      {status}
      {onjump}
    >
      {#snippet trigger(triggerProps)}
        {@render chip(triggerProps)}
      {/snippet}
    </StatusWhy>
  {:else}
    {@render chip({
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
      onclick: openWhy,
      onpointerenter: engagement.hoverIn,
      onfocus: engagement.focusIn,
    })}
  {/if}
{/if}
