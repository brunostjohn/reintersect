<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { HashSet } from "effect";
  import {
    DISCORD_PEOPLE_FILTER_OPTIONS,
    discordPeopleFilters,
  } from "$lib/components/chatImport/discord/people/discordPeopleCopy";
  import { DiscordPeopleDraft } from "$lib/components/chatImport/discord/people/discordPeopleDraft.svelte";
  import {
    STORY_DISCORD_CHANNELS,
    STORY_DISCORD_PEOPLE,
    STORY_DISCORD_SUGGESTED,
  } from "$lib/components/chatImport/discord/people/discordPeopleStoryFixtures";
  import PeopleToolbar from "./PeopleToolbar.svelte";
  import { peopleFilters } from "./peopleCopy";
  import { PeopleDraft } from "./peopleDraft.svelte";
  import {
    STORY_PEOPLE_MIXED,
    STORY_PEOPLE_SOLO,
    STORY_PEOPLE_SUGGESTED,
  } from "./peopleStoryFixtures";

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

  const discordDraft = (people = STORY_DISCORD_PEOPLE) => {
    const draft = new DiscordPeopleDraft({
      people: () => people,
      channels: () => STORY_DISCORD_CHANNELS,
      source: () => "oauth",
      failedIds: () => HashSet.empty(),
    });

    draft.seed(people);

    return draft;
  };

  const reviewing = () => {
    const draft = seeded(STORY_PEOPLE_SUGGESTED);

    draft.setFilter("suggested");

    return draft;
  };

  const discordSuggested = discordDraft(STORY_DISCORD_SUGGESTED);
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

<Story asChild name="Provider filters">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar
      draft={discordDraft()}
      filters={DISCORD_PEOPLE_FILTER_OPTIONS}
      selectAllLabel="Select everyone shown"
    />
  </div>
</Story>

<Story asChild name="Without filters">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar draft={discordDraft()} filters={[]} selectAllLabel="Select everyone shown" />
  </div>
</Story>

<Story asChild name="Suggested filter">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar draft={seeded(STORY_PEOPLE_SUGGESTED)} filters={peopleFilters(4)} />
  </div>
</Story>

<Story asChild name="Suggested filter applied">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar draft={reviewing()} filters={peopleFilters(4)} />
  </div>
</Story>

<Story asChild name="Provider filters with suggestions">
  <div class="w-[560px] rounded-xl border border-border/70">
    <PeopleToolbar
      draft={discordSuggested}
      filters={discordPeopleFilters({
        recent: discordSuggested.recentCount,
        others: discordSuggested.othersCount,
        suggested: discordSuggested.matches.suggestedCount,
      })}
      selectAllLabel="Select everyone shown"
    />
  </div>
</Story>

<Story asChild name="Phone suggested filter">
  <div class="w-[343px] rounded-xl border border-border/70">
    <PeopleToolbar draft={reviewing()} filters={peopleFilters(4)} />
  </div>
</Story>
