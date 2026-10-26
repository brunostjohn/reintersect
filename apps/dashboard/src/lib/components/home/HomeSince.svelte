<script lang="ts">
  import type { HomeLine } from "./homeLines";
  import Check from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import HomeLineItem from "./HomeLineItem.svelte";
  import { settle } from "./homeMotion";

  interface Props {
    lines: ReadonlyArray<HomeLine>;
    lookedAtLabel: string;
  }

  const { lines, lookedAtLabel }: Props = $props();
</script>

{#if lines.length === 0}
  <p
    class="flex h-9 items-center gap-2 px-2.5 text-[13px] text-muted-foreground"
    data-home-since="empty"
    in:settle
  >
    <Check class="size-3.5 shrink-0" aria-hidden="true" />
    {m.activity_since_nothing_new({ time: lookedAtLabel })}
  </p>
{:else}
  <section
    class="flex flex-col gap-1"
    aria-label={m.home_since_title()}
    data-home-since="lines"
    in:settle
  >
    <header class="flex h-7 items-baseline gap-2 px-2.5 pt-1">
      <h2 class="text-[13px] font-medium text-foreground">{m.home_since_title()}</h2>
      <span class="text-xs tabular-nums text-muted-foreground">
        {m.home_since_time({ time: lookedAtLabel })}
      </span>
    </header>
    <div class="flex flex-col divide-y divide-border/50 px-2.5">
      {#each lines as line (line.id)}
        <HomeLineItem {line} />
      {/each}
    </div>
  </section>
{/if}
