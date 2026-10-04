<script lang="ts">
  import type { RecapDecisionMode, RecapDecisionRowModel } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { ECHO_ACTION_CLASSES } from "$lib/components/calls/echo/echoAction";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";

  const STYLES = ECHO_ACTION_CLASSES.inline;

  interface Props {
    row: RecapDecisionRowModel;
    ondecide?: (mode: RecapDecisionMode) => void;
  }

  const { row, ondecide }: Props = $props();
</script>

{#snippet action(mode: RecapDecisionMode, pending: boolean)}
  {#if pending || ondecide}
    <div class="flex min-h-6 items-center">
      {#if pending}
        <span class={STYLES.status} role="status">
          <span class={STYLES.icon}><CallSpinner class="text-muted-foreground" /></span>
          <span class={STYLES.label}>{m.calls_recap_decision_working()}</span>
        </span>
      {:else}
        <button type="button" class={STYLES.button} onclick={() => ondecide?.(mode)}>
          {mode === "make" ? m.calls_recap_decision_make() : m.calls_recap_decision_update()}
        </button>
      {/if}
    </div>
  {/if}
{/snippet}

<li class="mt-1 flex gap-2 text-[13px] leading-6 text-muted-foreground">
  <span class="flex h-[1lh] w-3.5 shrink-0 items-center justify-center" aria-hidden="true">
    <Gavel class="size-3.5" />
  </span>
  <div class="flex min-w-0 flex-1 flex-col items-start gap-1">
    {#if row.state === "make"}
      {@render action("make", row.pending)}
    {:else}
      <a
        href={row.href}
        class="group rounded-sm [text-wrap:pretty] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span class="text-foreground/80 transition-colors duration-150 group-hover:text-foreground"
          >{m.calls_recap_decision_label({ title: row.title })}</span
        >
        {#if row.state === "open"}
          <span
            class="inline-flex items-center gap-1 whitespace-nowrap transition-colors duration-150 group-hover:text-foreground"
          >
            <span aria-hidden="true">·</span>
            <span>{m.calls_recap_decision_open()}</span>
            <ArrowUpRight class="size-3.5" aria-hidden="true" />
          </span>
        {/if}
      </a>
      {#if row.state === "update"}
        {@render action("update", row.pending)}
      {/if}
    {/if}
  </div>
</li>
