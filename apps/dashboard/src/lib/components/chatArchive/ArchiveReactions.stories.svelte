<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ArchiveReactions from "./ArchiveReactions.svelte";
  import ArchiveStoryProvider from "./ArchiveStoryProvider.svelte";

  interface StoryArgs {
    reactions: unknown;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Reactions",
    component: ArchiveReactions,
    render: template,
    args: {
      reactions: [
        { name: "tada", unicode: "🎉", count: 4, sourceUserIds: ["U1", "U2", "U3", "U4"] },
        { name: "shipit", unicode: null, count: 3, sourceUserIds: ["U1", "U2", "U3"] },
        { name: "blobdance", unicode: null, count: 2, sourceUserIds: ["U1", "U3"] },
      ],
    },
  });
</script>

{#snippet template(args: StoryArgs)}
  <ArchiveStoryProvider>
    <div class="p-3"><ArchiveReactions reactions={args.reactions} /></div>
  </ArchiveStoryProvider>
{/snippet}

<Story name="Populated" />

<Story name="Empty" args={{ reactions: [] }} />

<Story name="Malformed payload" args={{ reactions: { name: "tada" } }} />

<Story
  name="Discord reactions with a server emoji"
  args={{
    reactions: [
      { name: "🔥", unicode: "🔥", count: 4, sourceUserIds: [] },
      { name: "ShipIt", unicode: null, count: 2, sourceUserIds: [] },
      { name: "blobwave", unicode: null, count: 1, sourceUserIds: [] },
    ],
  }}
/>
