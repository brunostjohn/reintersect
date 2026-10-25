<script lang="ts">
  import type { PersonCardContext } from "$lib/components/persons";
  import type { PanePerson } from "./paneRows";
  import { m } from "@reintersect/copy/messages";
  import { cn, Popover } from "@reintersect/ui";
  import FaceStack from "$lib/components/circleChat/primitives/FaceStack.svelte";
  import { ActorAvatar, ActorChip } from "$lib/components/identity";
  import { PersonCardTrigger } from "$lib/components/persons";
  import { PANE_POPOVER_CLASS } from "./PaneStatusHistory.svelte";

  const FACES = 4;
  const NAME_CLASS =
    "min-w-0 text-[13px] font-medium leading-5 text-foreground [overflow-wrap:anywhere]";

  interface Props {
    people: ReadonlyArray<PanePerson>;
    context?: PersonCardContext;
    class?: string;
  }

  const { people, context, class: className }: Props = $props();

  const faces = $derived(people.slice(0, FACES));
  const overflow = $derived(people.length - faces.length);
  const label = $derived(m.circle_chat_pane_people_label({ count: people.length }));

  const roleOf = ({ author, waiting, started }: PanePerson) => {
    if (waiting && author.probable) return m.people_card_waiting_probably();
    if (waiting && author.isViewer) return m.circle_chat_pane_people_waiting_you();
    if (waiting) return m.circle_chat_pane_people_waiting();

    return started ? m.circle_chat_pane_people_started() : null;
  };
</script>

{#if people.length > 0}
  <Popover.Root>
    <Popover.Trigger>
      {#snippet child({ props })}
        <button
          {...props}
          type="button"
          class={cn(
            "flex h-7 shrink-0 items-center rounded-full px-1 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
          aria-label={label}
          data-circle-pane-people=""
        >
          <FaceStack {faces} key={(person) => person.author.actorId} size="sm" {overflow}>
            {#snippet face(person)}
              <ActorAvatar identity={person.author.identity} sizes="20px" class="size-full" />
            {/snippet}
          </FaceStack>
        </button>
      {/snippet}
    </Popover.Trigger>

    <Popover.Content class={PANE_POPOVER_CLASS} align="end" sideOffset={6} aria-label={label}>
      <ul class="flex max-h-80 flex-col overflow-y-auto">
        {#each people as person (person.author.actorId)}
          {@const role = roleOf(person)}
          {@const external = Boolean(person.author.personId)}
          {@const guessed = person.waiting && person.author.probable === true}
          <li class="flex min-w-0 items-center gap-2.5 px-2.5 py-1.5">
            <ActorAvatar
              identity={person.author.identity}
              sizes="24px"
              class="size-6 shrink-0"
              presence
            />
            <div class="flex min-w-0 flex-1 flex-col">
              <div class="flex min-w-0 flex-wrap items-center gap-x-1.5">
                {#if person.author.personId}
                  <PersonCardTrigger
                    personId={person.author.personId}
                    name={person.author.name}
                    {context}
                    class={NAME_CLASS}
                  >
                    {person.author.name}
                  </PersonCardTrigger>
                {:else}
                  <span class={NAME_CLASS}>{person.author.name}</span>
                  <ActorChip identity={person.author.identity} size="row" />
                {/if}
              </div>
              {#if external || role}
                <p
                  class="flex flex-wrap items-center gap-x-1 text-[11px] leading-4 text-muted-foreground"
                >
                  {#if external}
                    <span>{m.people_card_external()}</span>
                  {/if}
                  {#if external && role}
                    <span aria-hidden="true">·</span>
                  {/if}
                  {#if role}
                    <span
                      class={cn(person.waiting && "text-amber-700 dark:text-amber-400")}
                      data-pane-person-probable={guessed ? "" : undefined}
                    >
                      {role}
                    </span>
                  {/if}
                </p>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </Popover.Content>
  </Popover.Root>
{/if}
