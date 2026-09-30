<script lang="ts">
  import type { CallSummaryLine } from "./types";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    title: string;
    lines: readonly CallSummaryLine[];
    onCite?: (seq: number) => void;
  }

  const { title, lines, onCite }: Props = $props();

  const firstSeq = (cites: readonly string[]) => Number((cites[0] ?? "s0").slice(1));
</script>

{#if lines.length > 0}
  <section class="flex flex-col gap-1.5">
    <h4 class="text-xs font-semibold uppercase tracking-[0.09em] text-muted-foreground">{title}</h4>
    <ul class="flex flex-col gap-1">
      {#each lines as line (line.key)}
        <li class="relative pl-3.5 text-sm leading-relaxed [text-wrap:pretty]">
          <span
            class="absolute left-0.5 top-[0.6em] size-1 rounded-full bg-muted-foreground/60"
            aria-hidden="true"
          ></span>
          {#if line.owner}
            <span class="font-medium">{line.owner}:</span>
          {/if}
          {line.text}
          {#if line.due}
            <span
              class="whitespace-nowrap text-[11px] font-medium tabular-nums text-muted-foreground"
            >
              · {m.calls_recap_due({ date: line.due })}
            </span>
          {/if}
          {#if onCite && line.cites.length > 0}
            <button
              type="button"
              class="whitespace-nowrap rounded-sm text-[11px] tabular-nums text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onclick={() => onCite(firstSeq(line.cites))}
            >
              · {m.calls_recap_refs({ count: line.cites.length })}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}
