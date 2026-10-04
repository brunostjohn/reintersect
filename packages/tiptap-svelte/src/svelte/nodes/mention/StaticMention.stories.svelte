<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StaticMention from "./StaticMention.svelte";

  interface StoryMention {
    readonly id: string;
    readonly itemType: string;
    readonly text: string;
    readonly emoji?: string | null;
    readonly contextLabel?: string | null;
  }

  const { Story } = defineMeta({
    title: "Tiptap/Static Mention Chips",
    parameters: { layout: "fullscreen" },
  });

  const VIEWER_MEMBER_ID = "member-bruno";

  const PRICING: StoryMention = {
    id: "conversation-pricing-rethink",
    itemType: "agentConversation",
    text: "Pricing rethink",
  };

  const REINTERSECT: StoryMention = {
    id: "reintersect",
    itemType: "reintersect",
    text: "Reintersect",
  };

  const CONVERSATIONS: readonly StoryMention[] = [
    PRICING,
    {
      id: "conversation-migration-audit",
      itemType: "agentConversation",
      text: "Migration audit",
    },
    {
      id: "conversation-new-chat",
      itemType: "agentConversation",
      text: "New Chat",
    },
  ];

  const EVERY_TYPE: readonly StoryMention[] = [
    { id: VIEWER_MEMBER_ID, itemType: "person", text: "Bruno St John" },
    { id: "member-ada", itemType: "person", text: "Ada Lovelace" },
    { id: "team-design", itemType: "circle", text: "Design systems", emoji: "🎨" },
    {
      id: "post-compass",
      itemType: "post",
      text: "Where the compass points next",
      emoji: "🧭",
      contextLabel: "Design systems",
    },
    PRICING,
    REINTERSECT,
    { id: "mystery-1", itemType: "wormhole", text: "Something else" },
  ];
</script>

<script lang="ts">
  import { setMentionDataAdapter } from "./dataAdapter";
  import { mentionDataStub } from "./mentionDataFixtures";

  setMentionDataAdapter(mentionDataStub({ selfMemberId: VIEWER_MEMBER_ID }));
</script>

{#snippet prose(mentions: readonly StoryMention[])}
  <div class="max-w-[60ch] text-sm leading-7 text-foreground">
    <p>
      Picking this back up after the weekend, so here is where everything landed and who is holding
      which thread.
    </p>
    {#each mentions as mention (mention.id)}
      <p class="mt-3">
        Worth reading
        <StaticMention
          id={mention.id}
          text={mention.text}
          itemType={mention.itemType}
          emoji={mention.emoji}
          contextLabel={mention.contextLabel}
        />
        before the review lands.
      </p>
    {/each}
  </div>
{/snippet}

{#snippet ask()}
  <p class="max-w-[60ch] text-sm leading-7 text-foreground">
    <StaticMention id={REINTERSECT.id} text={REINTERSECT.text} itemType={REINTERSECT.itemType} />
    can you pull together what we agreed about the billing migration last week?
  </p>
{/snippet}

{#snippet themed(mentions: readonly StoryMention[])}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8">{@render prose(mentions)}</div>
    <div class="dark bg-background p-8">{@render prose(mentions)}</div>
  </div>
{/snippet}

<Story name="Agent conversations">{@render themed(CONVERSATIONS)}</Story>

<Story name="Every mention type">{@render themed(EVERY_TYPE)}</Story>

<Story name="Reintersect in a sentence">
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8">{@render ask()}</div>
    <div class="dark bg-background p-8">{@render ask()}</div>
  </div>
</Story>
