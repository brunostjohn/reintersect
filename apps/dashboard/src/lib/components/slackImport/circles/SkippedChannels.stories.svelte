<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CirclesDraftStory from "./CirclesDraftStory.svelte";
  import { STORY_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";
  import SkippedChannels from "./SkippedChannels.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Skipped channels",
    component: SkippedChannels,
  });

  const NOTHING_SKIPPED = STORY_CHANNELS.filter((channel) => channel.groupId !== null);
</script>

<Story asChild name="Collapsed">
  <CirclesDraftStory>
    {#snippet children(draft)}
      <SkippedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Open">
  <CirclesDraftStory>
    {#snippet children(draft)}
      <SkippedChannels {draft} open />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Read only">
  <CirclesDraftStory>
    {#snippet children(draft)}
      <SkippedChannels {draft} open editable={false} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Skipped by you">
  <CirclesDraftStory prepare={(draft) => draft.removeChannel("cchdeploys000000000000001")}>
    {#snippet children(draft)}
      <SkippedChannels {draft} open />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Nothing skipped">
  <CirclesDraftStory groups={STORY_GROUPS} channels={NOTHING_SKIPPED}>
    {#snippet children(draft)}
      <SkippedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>
