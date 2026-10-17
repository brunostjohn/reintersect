<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallRelationshipsStore } from "./callRelationships.svelte";
  import type { CallRelationshipPromise } from "./types";
  import Brain from "@lucide/svelte/icons/brain";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import PersonCardShell from "$lib/components/calls/panel/PersonCardShell.svelte";
  import { firstName, promiseMeta, shortDate, talkText } from "./relationshipModel";

  interface Props {
    identity: string;
    name: string;
    relationships: CallRelationshipsStore;
    onopen?: () => void;
    children: Snippet;
  }

  const { identity, name, relationships, onopen, children }: Props = $props();

  const LINE = "flex min-w-0 items-baseline gap-2";
  const TEXT = "line-clamp-2 min-w-0 text-[13px] leading-[1.4] text-foreground/80";
  const META = "shrink-0 whitespace-nowrap text-[11px] leading-[1.3] tabular-nums";

  const card = $derived(relationships.guest(identity));

  const activate = (active: boolean) => {
    if (active) relationships.refreshFor(identity);
  };
</script>

{#snippet owed(lead: string, promise: CallRelationshipPromise)}
  {@const meta = promiseMeta(promise)}
  <li class={LINE}>
    <span class={cn(TEXT, "flex-1")}>
      <span class="font-medium text-foreground">{lead}</span>
      {promise.text}
    </span>
    {#if meta}
      <span
        class={cn(
          META,
          promise.overdue ? "font-medium text-foreground/80" : "text-muted-foreground/60",
        )}
      >
        {meta}
      </span>
    {/if}
  </li>
{/snippet}

<PersonCardShell
  {name}
  hasContent={card !== null}
  resolved={relationships.settled}
  onactive={activate}
  {onopen}
>
  {@render children()}

  {#snippet details()}
    {#if card}
      <div class="flex flex-col gap-2 p-3">
        <div class="flex min-w-0 items-baseline justify-between gap-3">
          <p class="min-w-0 truncate text-[13px] font-medium text-foreground">{name}</p>
          <span class="min-w-0 shrink truncate text-xs text-muted-foreground/80">
            {card.company}
          </span>
        </div>

        <section class="border-t border-border/60 pt-2" aria-label={m.common_labels_from_memory()}>
          <p
            class="flex items-center gap-1.5 text-[11px] font-medium leading-[1.3] text-muted-foreground/70"
          >
            <Brain class="size-3 shrink-0" aria-hidden="true" />
            {m.common_labels_from_memory()}
          </p>

          <ul class="mt-1.5 flex flex-col gap-1">
            {#each card.talks as talk (talk.memberId)}
              <li class={TEXT}>{talkText(talk, card.name)}</li>
            {/each}

            {#if card.lastCall}
              <li class={LINE}>
                <a
                  href={card.lastCall.permalink}
                  class="{TEXT} flex-1 rounded-sm underline-offset-2 transition-colors duration-150 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {m.calls_relationships_last_time_with({ name: firstName(card.name) })}
                </a>
                <time
                  class="{META} text-muted-foreground/60"
                  datetime={new Date(card.lastCall.at).toISOString()}
                >
                  {shortDate(card.lastCall.at)}
                </time>
              </li>
            {/if}

            {#each card.theirs as promise (promise.memoryId)}
              {@render owed(m.calls_relationships_they_owe(), promise)}
            {/each}

            {#each card.ours as promise (promise.memoryId)}
              {@render owed(m.calls_relationships_you_owe(), promise)}
            {/each}
          </ul>
        </section>
      </div>
    {/if}
  {/snippet}
</PersonCardShell>
