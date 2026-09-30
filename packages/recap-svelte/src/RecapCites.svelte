<script lang="ts">
  import { formatCallTimestamp } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";

  const MAX_CITES = 3;

  interface Props {
    cites: readonly number[];
    times: ReadonlyMap<number, number>;
    onCite: (seq: number) => void;
    variant?: "inline" | "meta";
  }

  const { cites, times, onCite, variant = "inline" }: Props = $props();

  const shown = $derived(
    cites
      .flatMap((seq) => {
        const startMs = times.get(seq);

        return startMs === undefined ? [] : [{ seq, label: formatCallTimestamp(startMs) }];
      })
      .slice(0, MAX_CITES),
  );
</script>

{#snippet chips()}
  {#each shown as cite (cite.seq)}
    <button
      type="button"
      class="cite"
      aria-label={m.calls_recap_cite_jump({ time: cite.label })}
      onclick={() => onCite(cite.seq)}
    >
      {cite.label}
    </button>
  {/each}
{/snippet}

{#if shown.length > 0}
  {#if variant === "inline"}
    <span class="cites-inline">{@render chips()}</span>
  {:else}
    {@render chips()}
  {/if}
{/if}

<style lang="postcss">
  .cite {
    @apply relative inline-flex h-5 items-center rounded-full px-1.5;
    @apply text-[11px] font-medium tabular-nums transition-colors;
    @apply focus-visible:outline-none focus-visible:ring-2;
    color: hsl(var(--muted-foreground));
  }

  .cites-inline {
    @apply -my-0.5 ml-1 inline-flex whitespace-nowrap align-baseline;
  }

  .cite:focus-visible {
    --tw-ring-color: hsl(var(--ring));
  }

  @media (hover: hover) and (pointer: fine) {
    .cite:hover {
      background-color: hsl(var(--foreground) / 0.08);
      color: hsl(var(--foreground));
    }
  }

  .cite::after {
    @apply absolute inset-x-0 -inset-y-2.5;
    content: "";
  }
</style>
