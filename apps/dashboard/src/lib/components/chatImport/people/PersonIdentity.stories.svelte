<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PersonIdentity from "./PersonIdentity.svelte";
  import { STORY_PEOPLE_MIXED } from "./peopleStoryFixtures";
  import { personEmail } from "./personStatus";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Person identity",
    component: PersonIdentity,
  });
</script>

<Story asChild name="Variants">
  <ul class="flex w-[320px] flex-col gap-3 text-[13px]">
    {#each STORY_PEOPLE_MIXED as person (person.id)}
      <li class="flex min-w-0 flex-col leading-4">
        <PersonIdentity {person} email={personEmail(person)} />
      </li>
    {/each}
  </ul>
</Story>
