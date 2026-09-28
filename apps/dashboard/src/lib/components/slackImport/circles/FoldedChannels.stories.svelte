<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CirclesDraftStory from "./CirclesDraftStory.svelte";
  import {
    STORY_CHANNELS,
    STORY_FOLDED_CHANNELS,
    STORY_ONE_FOLD_CHANNELS,
  } from "./circlesStoryFixtures";
  import FoldedChannels from "./FoldedChannels.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Folded channels",
    component: FoldedChannels,
  });

  const LONG_NAME_CHANNELS = STORY_FOLDED_CHANNELS.map((channel) =>
    channel.name === "sev1-payments-outage"
      ? { ...channel, name: "sev1-payments-outage-eu-west-checkout-and-refunds-war-room" }
      : channel,
  );

  const openRowMenu = async () => {
    const body = within(document.body);

    await userEvent.click(
      await body.findByRole("button", { name: "Options for #incident-2291-checkout" }),
    );
  };
</script>

<Story asChild name="No folds">
  <CirclesDraftStory channels={STORY_CHANNELS}>
    {#snippet children(draft)}
      <FoldedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="One fold">
  <CirclesDraftStory channels={STORY_ONE_FOLD_CHANNELS}>
    {#snippet children(draft)}
      <FoldedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Several circles">
  <CirclesDraftStory channels={STORY_FOLDED_CHANNELS}>
    {#snippet children(draft)}
      <FoldedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Row menu" play={openRowMenu}>
  <CirclesDraftStory channels={STORY_FOLDED_CHANNELS}>
    {#snippet children(draft)}
      <FoldedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Excluded circle">
  <CirclesDraftStory
    channels={STORY_FOLDED_CHANNELS}
    prepare={(draft) => draft.toggleInclude("cgroupcustomers000000001")}
  >
    {#snippet children(draft)}
      <FoldedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Long names">
  <CirclesDraftStory channels={LONG_NAME_CHANNELS}>
    {#snippet children(draft)}
      <FoldedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Read only">
  <CirclesDraftStory channels={STORY_FOLDED_CHANNELS}>
    {#snippet children(draft)}
      <FoldedChannels {draft} editable={false} />
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Phone width" globals={{ viewport: { value: "mobile2", isRotated: false } }}>
  <CirclesDraftStory channels={STORY_FOLDED_CHANNELS}>
    {#snippet children(draft)}
      <FoldedChannels {draft} />
    {/snippet}
  </CirclesDraftStory>
</Story>
