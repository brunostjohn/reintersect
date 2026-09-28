<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PeopleToolbar from "./PeopleToolbar.svelte";
  import { PeopleDraft } from "./peopleDraft.svelte";
  import { STORY_PEOPLE_MIXED, STORY_PEOPLE_SOLO } from "./peopleStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/People toolbar",
    component: PeopleToolbar,
  });

  const seeded = (people = STORY_PEOPLE_MIXED) => {
    const draft = new PeopleDraft(() => people);

    draft.seed(people);

    return draft;
  };

  const cleared = () => {
    const draft = seeded();

    draft.toggleAllVisible();

    return draft;
  };

  const searching = () => {
    const draft = seeded();

    draft.search = "grace";

    return draft;
  };
</script>

<Story asChild name="All selected">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar draft={seeded()} />
  </div>
</Story>

<Story asChild name="None selected">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar draft={cleared()} />
  </div>
</Story>

<Story asChild name="Searching">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar draft={searching()} />
  </div>
</Story>

<Story asChild name="Nothing selectable">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar draft={seeded(STORY_PEOPLE_SOLO)} />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px] rounded-xl border border-border/70">
    <PeopleToolbar draft={seeded()} />
  </div>
</Story>
