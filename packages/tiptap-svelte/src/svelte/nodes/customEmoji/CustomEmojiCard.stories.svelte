<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type { CustomEmojiRecord } from "./adapter.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CustomEmojiCard from "./CustomEmojiCard.svelte";

  type StoryCard = ComponentProps<typeof CustomEmojiCard>;

  const { Story } = defineMeta({
    title: "Tiptap/Custom Emoji Card",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "w-[296px] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg";

  const DAY_MS = 24 * 60 * 60 * 1000;
  const NOW = Date.now();

  const emojiImage = (fill: string, glyph: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${fill}"/><text x="32" y="43" font-size="30" text-anchor="middle" fill="white" font-family="sans-serif">${glyph}</text></svg>`,
    )}`;

  const SHIPIT: CustomEmojiRecord = {
    id: "emoji-shipit",
    name: "shipit",
    teamId: null,
    src: emojiImage("#0f766e", "⛵"),
    srcset: undefined,
    animated: false,
    colourMap: null,
    meaning: "Shipped and celebrating",
    caption: "A sailboat on a teal tile",
    addedByMemberId: "member-ada",
    createdAt: NOW - 3 * DAY_MS,
    deletedAt: null,
    aliases: [],
  };

  const BLOBWAVE: CustomEmojiRecord = {
    ...SHIPIT,
    id: "emoji-blobwave",
    name: "blobwave",
    teamId: "team-design",
    src: emojiImage("#b45309", "~"),
    meaning: null,
    caption: "A wavy line on an orange tile",
    addedByMemberId: "member-grace",
    createdAt: NOW - 40 * DAY_MS,
  };

  const ADA = { id: "member-ada", name: "Ada Lovelace" };
  const GRACE = { id: "member-grace", name: "Grace Hopper" };

  const WORKSPACE: StoryCard = {
    record: SHIPIT,
    source: { kind: "workspace", name: "Acme" },
    addedBy: ADA,
  };

  const CIRCLE: StoryCard = {
    record: BLOBWAVE,
    source: { kind: "circle", teamId: "team-design", name: "Design", emoji: "🎨" },
    addedBy: GRACE,
  };

  const REMOVED: StoryCard = {
    record: { ...SHIPIT, deletedAt: NOW - 2 * 60 * 60 * 1000 },
    source: { kind: "workspace", name: "Acme" },
    addedBy: ADA,
  };

  const LONG_MEANING: StoryCard = {
    ...WORKSPACE,
    record: {
      ...SHIPIT,
      id: "emoji-shipit-long",
      meaning:
        "Shipped, celebrated, and already planning the retro about how we could have shipped it sooner",
    },
  };

  const NO_ADDER: StoryCard = {
    record: { ...SHIPIT, addedByMemberId: null },
    source: { kind: "workspace", name: "Acme" },
    addedBy: null,
  };
</script>

{#snippet panel(cards: readonly StoryCard[])}
  <div class="flex flex-col gap-6">
    {#each cards as card (`${card.record.id}-${card.record.deletedAt}`)}
      <div class={FRAME}>
        <CustomEmojiCard record={card.record} source={card.source} addedBy={card.addedBy} />
      </div>
    {/each}
  </div>
{/snippet}

{#snippet themed(cards: readonly StoryCard[])}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8 text-foreground">{@render panel(cards)}</div>
    <div class="dark bg-background p-8 text-foreground">{@render panel(cards)}</div>
  </div>
{/snippet}

<Story name="Workspace emoji">{@render themed([WORKSPACE])}</Story>

<Story name="Circle emoji">{@render themed([CIRCLE])}</Story>

<Story name="Removed emoji">{@render themed([REMOVED])}</Story>

<Story name="Meanings">{@render themed([WORKSPACE, CIRCLE, LONG_MEANING])}</Story>

<Story name="No adder">{@render themed([NO_ADDER])}</Story>
