<script lang="ts">
  import type { CallRewindLine } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import MorphName from "$lib/components/calls/recorder/MorphName.svelte";
  import { emerge, LIVE_CARD, sink } from "./liveCard";

  interface Props {
    lines: readonly CallRewindLine[];
    open: boolean;
  }

  const { lines, open }: Props = $props();

  const titleId = $props.id();
</script>

{#if open}
  <section aria-labelledby={titleId} class={LIVE_CARD} in:emerge out:sink>
    <h2 id={titleId} class="shrink-0 px-4 pt-3 text-[11px] font-medium text-muted-foreground">
      {m.calls_stage_rewind_title()}
    </h2>

    <div
      class="flex min-h-0 flex-col-reverse overflow-y-auto overscroll-contain px-4 pb-4 pt-3 [mask-image:linear-gradient(to_bottom,transparent,black_12px)]"
    >
      {#if lines.length === 0}
        <p class="text-[13px] leading-snug text-muted-foreground">{m.calls_stage_rewind_empty()}</p>
      {:else}
        <ol class="flex flex-col gap-3">
          {#each lines as line (line.id)}
            <li class="flex flex-col gap-0.5">
              <MorphName
                name={line.name}
                class="text-[12px] font-medium leading-4 text-muted-foreground"
              />
              <p class="text-[13px] leading-snug text-pretty">
                {#each line.segments as segment (segment.id)}
                  <span class={cn(!segment.final && "text-foreground/70")}>{segment.text}</span>
                  {" "}
                {/each}
              </p>
            </li>
          {/each}
        </ol>
      {/if}
    </div>
  </section>
{/if}
