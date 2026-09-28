<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CirclesDraftStory from "./CirclesDraftStory.svelte";
  import { STORY_CHANNELS, STORY_GROUPS } from "./circlesStoryFixtures";
  import ProposedCircleCard from "./ProposedCircleCard.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Proposed circle card",
    component: ProposedCircleCard,
  });

  const ENGINEERING = "cgroupengineering00000001";

  const CUSTOMERS = "cgroupcustomers000000001";

  const BARE_GROUPS = STORY_GROUPS.map((group) => ({ ...group, proposedReason: null }));

  const BARE_CHANNELS = STORY_CHANNELS.map((channel) => ({ ...channel, purpose: "", topic: "" }));

  const openIncidentsMenu = async () => {
    const body = within(document.body);

    await userEvent.click(await body.findByRole("button", { name: "Options for #incidents" }));
  };
</script>

<Story asChild name="Populated">
  <CirclesDraftStory>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.key === ENGINEERING) as group (group.key)}
        <ProposedCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Excluded">
  <CirclesDraftStory prepare={(draft) => draft.toggleInclude(ENGINEERING)}>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.key === ENGINEERING) as group (group.key)}
        <ProposedCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Private channel">
  <CirclesDraftStory>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.key === CUSTOMERS) as group (group.key)}
        <ProposedCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Blank name">
  <CirclesDraftStory prepare={(draft) => draft.rename(ENGINEERING, "")}>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.key === ENGINEERING) as group (group.key)}
        <ProposedCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="No description or reason">
  <CirclesDraftStory groups={BARE_GROUPS} channels={BARE_CHANNELS}>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.key === ENGINEERING) as group (group.key)}
        <ProposedCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Chip menu" play={openIncidentsMenu}>
  <CirclesDraftStory>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.key === ENGINEERING) as group (group.key)}
        <ProposedCircleCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="All cards">
  <CirclesDraftStory>
    {#snippet children(draft)}
      <div class="flex flex-col gap-2.5">
        {#each draft.groups.filter((group) => !group.isGeneral) as group (group.key)}
          <ProposedCircleCard {draft} {group} />
        {/each}
      </div>
    {/snippet}
  </CirclesDraftStory>
</Story>
