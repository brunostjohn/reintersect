<script lang="ts">
  import type { CallRelationshipPromise, DoorwayRelationship } from "./types";
  import Brain from "@lucide/svelte/icons/brain";
  import Clock from "@lucide/svelte/icons/clock";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { promiseMeta, shortDate } from "./relationshipModel";

  interface Props {
    relationship: DoorwayRelationship;
  }

  const { relationship }: Props = $props();

  const titleId = $props.id();

  const ROW = "flex min-w-0 items-start gap-2 rounded-md px-1.5 py-1 text-[13px] leading-snug";
  const GLYPH = "flex h-[1lh] shrink-0 items-center";
</script>

{#snippet meta(text: string | null, strong = false)}
  {#if text}
    <span class="flex h-[1lh] shrink-0 items-center pl-1">
      <span
        class={cn(
          "whitespace-nowrap text-[11px] leading-none tabular-nums",
          strong ? "font-medium text-foreground/80" : "text-muted-foreground",
        )}
      >
        {text}
      </span>
    </span>
  {/if}
{/snippet}

{#snippet owed(lead: string, promise: CallRelationshipPromise)}
  <li class={ROW}>
    <span class={GLYPH} aria-hidden="true">
      <Clock class="size-3.5 text-muted-foreground" />
    </span>
    <span class="line-clamp-2 min-w-0 flex-1 [text-wrap:pretty]">
      <span class="font-medium">{lead}</span>
      <span class="text-foreground/80">{promise.text}</span>
    </span>
    {@render meta(promiseMeta(promise), promise.overdue)}
  </li>
{/snippet}

<section aria-labelledby={titleId} class="flex min-w-0 flex-col">
  <p
    id={titleId}
    class="flex min-w-0 items-center gap-1.5 text-[11px] font-medium leading-4 text-muted-foreground"
  >
    <Brain class="size-3 shrink-0" aria-hidden="true" />
    {m.common_labels_from_memory()}
  </p>

  <ul class="-mx-1.5 -mb-1 mt-2 flex flex-col">
    {#if relationship.lastCall}
      <li class="min-w-0">
        <a
          href={relationship.lastCall.permalink}
          class={cn(
            ROW,
            "transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
        >
          <span class={GLYPH} aria-hidden="true">
            <Phone class="size-3.5 text-muted-foreground" />
          </span>
          <span class="min-w-0 flex-1 font-medium [text-wrap:pretty]">
            {m.calls_relationships_last_time_with({ name: relationship.name })}
          </span>
          {@render meta(shortDate(relationship.lastCall.at))}
        </a>
      </li>
    {/if}

    {#if relationship.theirs}
      {@render owed(m.calls_relationships_they_owe(), relationship.theirs)}
    {/if}

    {#if relationship.ours}
      {@render owed(m.calls_relationships_you_owe(), relationship.ours)}
    {/if}
  </ul>
</section>
