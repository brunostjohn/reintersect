<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CirclesDraftStory from "./CirclesDraftStory.svelte";
  import { STORY_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";
  import GeneralCircleCard from "./GeneralCircleCard.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/General circle card",
    component: GeneralCircleCard,
  });

  const WITHOUT_GENERAL_CHANNEL = STORY_CHANNELS.filter((channel) => channel.name !== "general");
</script>

<Story asChild name="Populated">
  <CirclesDraftStory>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.isGeneral) as group (group.key)}
        <GeneralCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="No channels">
  <CirclesDraftStory groups={STORY_GROUPS} channels={WITHOUT_GENERAL_CHANNEL}>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.isGeneral) as group (group.key)}
        <GeneralCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>
