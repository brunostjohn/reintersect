<script lang="ts">
  import type { PanePerson } from "./paneRows";
  import { m } from "@reintersect/copy/messages";
  import { cn, Popover } from "@reintersect/ui";
  import FaceStack from "$lib/components/circleChat/primitives/FaceStack.svelte";
  import { ActorAvatar, ActorChip } from "$lib/components/identity";
  import { PANE_POPOVER_CLASS } from "./PaneStatusHistory.svelte";

  const FACES = 4;

  interface Props {
    people: ReadonlyArray<PanePerson>;
    class?: string;
  }

  const { people, class: className }: Props = $props();

  const faces = $derived(people.slice(0, FACES));
  const overflow = $derived(people.length - faces.length);
  const label = $derived(m.circle_chat_pane_people_label({ count: people.length }));

  const roleOf = ({ author, waiting, started }: PanePerson) => {
    if (waiting) {
      return author.isViewer
        ? m.circle_chat_pane_people_waiting_you()
        : m.circle_chat_pane_people_waiting();
    }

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
          <li class="flex min-w-0 items-center gap-2.5 px-2.5 py-1.5">
            <ActorAvatar
              identity={person.author.identity}
              sizes="24px"
              class="size-6 shrink-0"
              presence
            />
            <span class="min-w-0 truncate text-[13px] font-medium leading-5 text-foreground">
              {person.author.name}
            </span>
            <ActorChip identity={person.author.identity} size="row" />
            {#if role}
              <span
                class={cn(
                  "ml-auto shrink-0 text-[11px] leading-4",
                  person.waiting ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground",
                )}
              >
                {role}
              </span>
            {/if}
          </li>
        {/each}
      </ul>
    </Popover.Content>
  </Popover.Root>
{/if}
