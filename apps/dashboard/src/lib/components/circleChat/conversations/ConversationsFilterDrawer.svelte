<script lang="ts">
  import type { CircleStatusOption, ConversationPhase } from "$lib/components/circleChat/types";
  import type { ConversationsFilters } from "./conversationsFilters";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import { m } from "@reintersect/copy/messages";
  import { LOOP_PHASES } from "@reintersect/effect/schema";
  import { Button, cn, Drawer, Input } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { Array } from "effect";
  import { phaseLabel } from "$lib/components/circleChat/primitives";
  import { viewPillClass } from "$lib/components/circleChat/primitives/viewControls";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useConversationPeopleSearch } from "./conversationPeopleSearch.svelte";

  interface Props {
    circleSlug: string;
    filters: ConversationsFilters;
    statuses: ReadonlyArray<CircleStatusOption>;
    onchange: (filters: ConversationsFilters) => void;
  }

  const { circleSlug, filters, statuses, onchange }: Props = $props();

  let open = $state(false);
  let personQuery = $state("");

  const active = $derived(Array.filter(statuses, (status) => status.state === "active"));
  const groups = $derived(
    Array.map(LOOP_PHASES, (phase) => ({
      phase,
      statuses: Array.filter(active, (status) => status.phase === phase && status.id !== null),
    })),
  );
  const count = $derived(Number(filters.status !== null) + Number(filters.person !== null));
  const people = useConversationPeopleSearch(() => ({
    circleSlug,
    query: personQuery,
    selectedId: filters.person,
  }));
  const searchingPeople = $derived(people.searching);
  const shownPeople = $derived(people.shown);

  const chipClass = (selected: boolean) =>
    cn(
      viewPillClass(selected),
      "max-w-full border",
      selected ? "border-foreground/50" : "border-border text-foreground/80",
    );
</script>

{#snippet statusChip(value: string | null, label: string, phase: ConversationPhase | null)}
  <button
    type="button"
    class={chipClass(filters.status === value)}
    aria-pressed={filters.status === value}
    onclick={() => onchange({ ...filters, status: value })}
  >
    {#if phase}
      <PhaseGlyph {phase} />
    {/if}
    <span class="min-w-0 truncate">{label}</span>
  </button>
{/snippet}

<Drawer.Root
  bind:open
  onOpenChange={(next) => {
    if (next) personQuery = "";
  }}
>
  <Drawer.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        class={cn(
          "h-9 shrink-0 gap-1.5 rounded-md px-2.5 text-[13px] font-medium",
          count === 0
            ? "text-muted-foreground hover:text-foreground"
            : "bg-muted text-foreground hover:bg-muted",
        )}
        aria-label={count === 0 ? undefined : m.circle_chat_views_conversations_filters_active({ count })}
        data-conversations-filters-trigger=""
      >
        <span class="flex size-4 items-center justify-center" aria-hidden="true">
          {#if count === 0}
            <ListFilter class="size-3.5" />
          {:else}
            <span
              class="flex size-4 items-center justify-center rounded-full bg-foreground text-[10px] font-semibold tabular-nums leading-none text-background"
            >
              {count}
            </span>
          {/if}
        </span>
        {m.circle_chat_views_conversations_filters()}
      </Button>
    {/snippet}
  </Drawer.Trigger>

  <Drawer.Content class="max-h-[85dvh]" data-conversations-filter-drawer="">
    <Drawer.Header class="flex min-h-14 flex-row items-center justify-between gap-3 px-4 pb-1 pt-3">
      <Drawer.Title class="text-base font-semibold">
        {m.circle_chat_views_conversations_filters()}
      </Drawer.Title>
      {#if count > 0}
        <Button
          variant="ghost"
          size="sm"
          class="-mr-2 h-9 px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground"
          onclick={() => onchange({ ...filters, status: null, person: null })}
        >
          {m.circle_chat_views_conversations_clear_filters()}
        </Button>
      {/if}
    </Drawer.Header>

    <div class="flex min-h-0 flex-col gap-5 overflow-y-auto px-4 pb-2 pt-2">
      <fieldset class="min-w-0">
        <legend class="mb-2 text-xs font-medium leading-4 text-muted-foreground">
          {m.circle_chat_views_conversations_status_filter()}
        </legend>
        <div class="flex flex-wrap gap-1.5">
          {@render statusChip(null, m.circle_chat_views_conversations_status_any(), null)}
          {#each groups as group (group.phase)}
            {@render statusChip(group.phase, phaseLabel(group.phase), group.phase)}
            {#each group.statuses as status (status.id)}
              {#if status.id && status.label}
                {@render statusChip(status.id, status.label, null)}
              {/if}
            {/each}
          {/each}
        </div>
      </fieldset>

      <fieldset class="min-w-0">
        <legend class="mb-2 text-xs font-medium leading-4 text-muted-foreground">
          {m.circle_chat_views_conversations_person_filter()}
        </legend>
        <Input
          bind:value={personQuery}
          type="text"
          autocomplete="off"
          placeholder={m.circle_chat_views_conversations_person_search()}
          aria-label={m.circle_chat_views_conversations_person_search()}
          class="mb-2 h-10"
          data-conversations-person-search=""
        />
        <div class="flex flex-wrap gap-1.5">
          {#if !searchingPeople}
            <button
              type="button"
              class={chipClass(filters.person === null)}
              aria-pressed={filters.person === null}
              onclick={() => onchange({ ...filters, person: null })}
            >
              {m.circle_chat_views_conversations_person_any()}
            </button>
          {/if}
          {#each shownPeople as person (person.memberId)}
            <button
              type="button"
              class={chipClass(filters.person === person.memberId)}
              aria-pressed={filters.person === person.memberId}
              onclick={() => onchange({ ...filters, person: person.memberId })}
            >
              <AvatarWrapper
                sizes="16px"
                memberId={person.memberId}
                user={person.user}
                class="size-4"
              />
              <span class="min-w-0 truncate">{person.name}</span>
            </button>
          {/each}
          {#if people.noMatches}
            <p class="py-1.5 text-[13px] text-muted-foreground">
              {m.common_feedback_no_matches_for({ query: personQuery.trim() })}
            </p>
          {/if}
        </div>
      </fieldset>
    </div>

    <Drawer.Footer class="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
      <Button variant="secondary" class="h-11 w-full text-sm" onclick={() => (open = false)}>
        {m.common_actions_done()}
      </Button>
    </Drawer.Footer>
  </Drawer.Content>
</Drawer.Root>
