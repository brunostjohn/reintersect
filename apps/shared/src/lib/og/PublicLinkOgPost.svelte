<script lang="ts">
  import type { PublicLinkOgPostCard } from "./publicLinkTypes";
  import ConnectOgTile from "./ConnectOgTile.svelte";
  import OgFaceStack from "./OgFaceStack.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";

  const EMOJI_BOX = 112;

  const EMOJI_SIZE = 100;

  const TILE_SIZE = 30;

  const FACE_SIZE = 56;

  const TITLE = { leading: 1.02, tracking: -0.032, lines: 3 } as const;

  const NEUTRAL = "#fafafa";

  interface Props {
    card: PublicLinkOgPostCard;
  }

  const { card }: Props = $props();

  const titleWrap = $derived(card.title.balance ? "balance" : "wrap");
</script>

<div
  style="display: flex; flex-direction: column; width: 1200px; height: 630px; padding: 60px 72px 56px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  {#if card.circle === null}
    <PublicLinkOgHeader header={card.header} />
  {:else}
    <div style="display: flex; align-items: center;">
      {#if card.circle.emoji !== null}
        <div
          style="display: flex; width: {EMOJI_BOX}px; height: {EMOJI_BOX}px; flex-shrink: 0; margin-right: 28px; align-items: center; justify-content: center; font-size: {EMOJI_SIZE}px; line-height: 1;"
        >
          {card.circle.emoji}
        </div>
      {/if}
      <div
        style="display: flex; min-width: 0; flex-grow: 1; flex-basis: 0; flex-direction: column;"
      >
        <div
          style="display: block; font-size: 46px; font-weight: 600; line-height: 1.12; letter-spacing: -1.2px; color: {card.circle.accent ?? NEUTRAL}; line-clamp: 1;"
        >
          {card.circle.name}
        </div>
        <div style="display: flex; min-width: 0; margin-top: 12px; align-items: center;">
          <ConnectOgTile tile={card.header.tile} size={TILE_SIZE} />
          <div
            style="display: block; min-width: 0; margin-left: 12px; font-size: 26px; font-weight: 500; line-height: 1.25; color: #a1a1aa; line-clamp: 1;"
          >
            {card.header.label}
          </div>
        </div>
      </div>
    </div>
  {/if}
  <div style="display: flex; flex-grow: 1; align-items: center; padding: 28px 0;">
    <div
      style="display: block; width: 100%; font-size: {card.title.size}px; font-weight: 600; line-height: {TITLE.leading}; letter-spacing: {card.title.size * TITLE.tracking}px; text-wrap: {titleWrap}; line-clamp: {TITLE.lines};"
    >
      {card.title.text}
    </div>
  </div>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <div style="display: flex; min-width: 0; align-items: center;">
      <OgFaceStack faces={card.people.faces} size={FACE_SIZE} />
      {#if card.people.label !== null}
        <div
          style="display: block; min-width: 0; margin-left: 20px; font-size: 28px; font-weight: 500; line-height: 1.2; line-clamp: 1;"
        >
          {card.people.label}
        </div>
      {/if}
    </div>
    <OgWordmark height={30} />
  </div>
</div>
