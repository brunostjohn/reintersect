<script module lang="ts">
  import type { PersonEntry } from "./peopleDraft.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array, Option } from "effect";
  import PersonRow from "./PersonRow.svelte";
  import { PeopleDraft } from "./peopleDraft.svelte";
  import { STORY_PEOPLE_MIXED, STORY_PEOPLE_SUGGESTED } from "./peopleStoryFixtures";
  import { SuggestionReview } from "./suggestionReview";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Person row",
    component: PersonRow,
  });

  const draft = new PeopleDraft(() => STORY_PEOPLE_MIXED);

  draft.seed(STORY_PEOPLE_MIXED);
  draft.toggle("radia");

  const suggested = new PeopleDraft(() => STORY_PEOPLE_SUGGESTED);

  suggested.seed(STORY_PEOPLE_SUGGESTED);
  suggested.matches.accept("alan");

  const review = new SuggestionReview(() => suggested);

  const suggestedEntries = Array.filter(suggested.entries, ({ person }) => person.id !== "ada");

  const single = Option.getOrThrow(suggested.entryOf("grace"));

  const hasMenu = ({ person }: PersonEntry) =>
    suggested.matches.isMatched(person.id) ||
    Option.isSome(suggested.matches.pendingFor(person.id));
</script>

{#snippet suggestionRows()}
  {#each suggestedEntries as entry (entry.person.id)}
    <li>
      <PersonRow
        {entry}
        draft={suggested}
        suggestion={review.rowSuggestion(entry.person.id)}
        menuSlot
        onMenu={hasMenu(entry) ? () => undefined : undefined}
      />
    </li>
  {/each}
{/snippet}

<Story asChild name="Statuses">
  <ul class="w-[560px] divide-y divide-border/50 rounded-xl border border-border/70">
    {#each draft.entries as entry (entry.person.id)}
      <li><PersonRow {entry} {draft} /></li>
    {/each}
  </ul>
</Story>

<Story asChild name="Phone width">
  <ul class="w-[343px] divide-y divide-border/50 rounded-xl border border-border/70">
    {#each draft.entries as entry (entry.person.id)}
      <li><PersonRow {entry} {draft} /></li>
    {/each}
  </ul>
</Story>

<Story asChild name="Suggestion">
  <ul class="@container/people w-[560px] rounded-xl border border-border/70">
    <li>
      <PersonRow
        entry={single}
        draft={suggested}
        suggestion={review.rowSuggestion("grace")}
        menuSlot
        onMenu={() => undefined}
      />
    </li>
  </ul>
</Story>

<Story asChild name="Suggestion rows">
  <ul
    class="@container/people w-[560px] divide-y divide-border/50 rounded-xl border border-border/70"
  >
    {@render suggestionRows()}
  </ul>
</Story>

<Story asChild name="Phone suggestion rows">
  <ul
    class="@container/people w-[343px] divide-y divide-border/50 rounded-xl border border-border/70"
  >
    {@render suggestionRows()}
  </ul>
</Story>
