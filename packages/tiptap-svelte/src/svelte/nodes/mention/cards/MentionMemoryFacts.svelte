<script module lang="ts">
  const MENTION_MEMORY_FACT_LIMIT = 3;
</script>

<script lang="ts">
  import type { MentionMemoryFact } from "#svelte/nodes/mention/types.ts";
  import { m } from "@reintersect/copy/messages";
  import Skeleton from "@reintersect/ui/components/Skeleton";
  import { relativeAge } from "@reintersect/ui/relativeAge";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    noun?: string;
    facts?: readonly MentionMemoryFact[];
    loading?: boolean;
    error?: boolean;
    onShown?: (factCount: number) => void;
    class?: string;
  }

  const {
    noun,
    facts = [],
    loading = false,
    error = false,
    onShown,
    class: className,
  }: Props = $props();

  const now = Date.now();
  const lines = $derived(
    facts.slice(0, MENTION_MEMORY_FACT_LIMIT).map((fact) => ({
      id: fact.id,
      text: fact.text,
      datetime: new Date(fact.createdAt).toISOString(),
      age: relativeAge(fact.createdAt, now, "narrow"),
    })),
  );
  let reported = false;

  $effect(() => {
    if (!noun || loading || error || reported || lines.length === 0) return;

    reported = true;
    onShown?.(lines.length);
  });
</script>

{#if noun && (loading || error || lines.length > 0)}
  <section
    class={cn("border-t border-border/60", className)}
    aria-label={m.mentions_memory_facts_title({ noun })}
    aria-busy={loading}
  >
    <p class="text-[11px] font-medium leading-[1.3] text-muted-foreground/70">
      {m.mentions_memory_facts_title({ noun })}
    </p>
    {#if loading}
      <div class="mt-1.5 space-y-1.5">
        <span class="sr-only">{m.common_status_loading()}</span>
        <Skeleton class="h-4 w-full" />
        <Skeleton class="h-4 w-3/4" />
      </div>
    {:else if error}
      <p class="mt-1.5 text-xs text-muted-foreground" role="alert">
        {m.editor_details_load_failed()}
      </p>
    {:else}
      <ul class="mt-1.5 flex flex-col gap-1">
        {#each lines as line (line.id)}
          <li class="flex items-baseline gap-2">
            <span class="line-clamp-2 min-w-0 flex-1 text-[13px] leading-[1.4] text-foreground/80">
              {line.text}
            </span>
            <time
              class="shrink-0 select-none whitespace-nowrap text-[11px] leading-[1.3] text-muted-foreground/60"
              datetime={line.datetime}
              >{line.age}</time
            >
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}
