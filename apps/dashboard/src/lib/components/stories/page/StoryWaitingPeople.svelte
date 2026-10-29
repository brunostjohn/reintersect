<script lang="ts">
  import type { StoryWaitingPersonView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { PersonCardTrigger } from "$lib/components/persons";
  import PersonFace from "$lib/components/persons/PersonFace.svelte";
  import { storyWaitingPersonName } from "./storyWaitingPeople";

  interface Props {
    people: ReadonlyArray<StoryWaitingPersonView>;
  }

  const { people }: Props = $props();
</script>

{#if people.length > 0}
  <ul
    class="m-0 flex min-w-0 list-none flex-wrap items-center gap-x-2.5 gap-y-1 p-0"
    aria-label={m.stories_page_waiting_people()}
    data-story-waiting-people=""
  >
    {#each people as person (person.personId)}
      <li
        class="flex h-7 min-w-0 items-center gap-1.5 text-[13px] leading-5"
        data-story-waiting-person={person.personId}
        data-story-waiting-probable={person.probable ? "" : undefined}
      >
        <PersonCardTrigger
          personId={person.personId}
          name={person.name}
          class="inline-flex min-w-0 items-center gap-1.5 text-foreground/80 transition-colors hover:text-foreground"
        >
          <PersonFace {person} sizes="16px" class="size-4 shrink-0" />
          <span class="min-w-0 truncate" data-story-waiting-name="">
            {storyWaitingPersonName(person)}
          </span>
        </PersonCardTrigger>
        <span class="shrink-0 text-muted-foreground">{m.people_external_mark()}</span>
      </li>
    {/each}
  </ul>
{/if}
