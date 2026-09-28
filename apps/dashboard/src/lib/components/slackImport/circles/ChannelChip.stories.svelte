<script module lang="ts">
  import type { CirclesDraft } from "./circlesDraft.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChannelChip from "./ChannelChip.svelte";
  import CirclesDraftStory from "./CirclesDraftStory.svelte";
  import { STORY_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Channel chip",
    component: ChannelChip,
  });

  const ENGINEERING = "cgroupengineering00000001";

  const DEPLOYS = "cchdeploys000000000000001";

  const LONG_NAME_CHANNELS = STORY_CHANNELS.map((channel) =>
    channel.id === DEPLOYS
      ? { ...channel, name: "deploys-and-release-coordination-for-the-platform-team" }
      : channel,
  );

  const PRIVATE_CHANNELS = STORY_CHANNELS.map((channel) =>
    channel.id === DEPLOYS ? { ...channel, isPrivate: true } : channel,
  );

  const SOLE_GROUP = STORY_GROUPS.filter((group) => group.id === ENGINEERING);

  const SOLE_GROUP_CHANNELS = STORY_CHANNELS.filter((channel) => channel.groupId === ENGINEERING);
</script>

{#snippet deploysChip(draft: CirclesDraft)}
  <div class="flex max-w-60">
    {#each draft.channelsFor(ENGINEERING).filter(({ id }) => id === DEPLOYS) as channel (channel.id)}
      <ChannelChip {draft} {channel} />
    {/each}
  </div>
{/snippet}

<Story asChild name="Default">
  <CirclesDraftStory children={deploysChip} />
</Story>

<Story asChild name="Long name">
  <CirclesDraftStory channels={LONG_NAME_CHANNELS} children={deploysChip} />
</Story>

<Story asChild name="Private">
  <CirclesDraftStory channels={PRIVATE_CHANNELS} children={deploysChip} />
</Story>

<Story asChild name="No other circles">
  <CirclesDraftStory groups={SOLE_GROUP} channels={SOLE_GROUP_CHANNELS} children={deploysChip} />
</Story>
