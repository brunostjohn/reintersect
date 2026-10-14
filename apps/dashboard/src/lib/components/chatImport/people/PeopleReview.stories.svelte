<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PeopleReview from "./PeopleReview.svelte";
  import {
    STORY_PEOPLE_LARGE_REVIEWED,
    STORY_PEOPLE_REVIEWED,
    STORY_PEOPLE_SOLO,
  } from "./peopleStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/People review",
    component: PeopleReview,
  });

  const NOBODY_INVITED = STORY_PEOPLE_REVIEWED.filter(
    (person) => person.inviteStatus !== "invited",
  );
</script>

<Story asChild name="Outcomes">
  <div class="w-[560px]"><PeopleReview people={STORY_PEOPLE_REVIEWED} /></div>
</Story>

<Story asChild name="Nobody invited">
  <div class="w-[560px]"><PeopleReview people={NOBODY_INVITED} /></div>
</Story>

<Story asChild name="Just you">
  <div class="w-[560px]"><PeopleReview people={STORY_PEOPLE_SOLO} /></div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]"><PeopleReview people={STORY_PEOPLE_REVIEWED} /></div>
</Story>

<Story asChild name="2,000 people" exportName="TwoThousandPeople">
  <div class="w-[560px]"><PeopleReview people={STORY_PEOPLE_LARGE_REVIEWED} /></div>
</Story>
