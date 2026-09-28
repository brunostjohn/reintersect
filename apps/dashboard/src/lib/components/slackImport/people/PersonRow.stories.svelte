<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PersonRow from "./PersonRow.svelte";
  import { PeopleDraft } from "./peopleDraft.svelte";
  import { STORY_PEOPLE_MIXED } from "./peopleStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Person row",
    component: PersonRow,
  });

  const draft = new PeopleDraft(() => STORY_PEOPLE_MIXED);

  draft.seed(STORY_PEOPLE_MIXED);
  draft.toggle("radia");
</script>

<Story asChild name="Statuses">
  <ul class="w-[560px] divide-y divide-border/50 rounded-xl border border-border/70">
    {#each draft.entries as entry (entry.person.id)}
      <PersonRow {entry} {draft} />
    {/each}
  </ul>
</Story>

<Story asChild name="Phone width">
  <ul class="w-[343px] divide-y divide-border/50 rounded-xl border border-border/70">
    {#each draft.entries as entry (entry.person.id)}
      <PersonRow {entry} {draft} />
    {/each}
  </ul>
</Story>
