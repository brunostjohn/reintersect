<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleReviewCard from "./CircleReviewCard.svelte";
  import CirclesDraftStory from "./CirclesDraftStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Circle review card",
    component: CircleReviewCard,
  });
</script>

<Story asChild name="General">
  <CirclesDraftStory>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.isGeneral) as group (group.key)}
        <CircleReviewCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="With a private channel">
  <CirclesDraftStory>
    {#snippet children(draft)}
      {#each draft.groups.filter((group) => group.name === "Customers") as group (group.key)}
        <CircleReviewCard {draft} {group} />
      {/each}
    {/snippet}
  </CirclesDraftStory>
</Story>

<Story asChild name="Every circle">
  <CirclesDraftStory>
    {#snippet children(draft)}
      <div class="flex flex-col gap-2.5">
        {#each draft.groups as group (group.key)}
          <CircleReviewCard {draft} {group} />
        {/each}
      </div>
    {/snippet}
  </CirclesDraftStory>
</Story>
