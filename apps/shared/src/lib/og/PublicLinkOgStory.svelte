<script lang="ts">
  import type { PublicLinkOgStoryCard } from "./publicLinkTypes";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import OgFaceStack from "./OgFaceStack.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";
  import PublicLinkOgPhase from "./PublicLinkOgPhase.svelte";
  import { STORY_OG_EMOJI_BOX, STORY_OG_EMOJI_GAP } from "./publicStoryCard";

  const INK = "#09090b";

  const PAPER = "#fafafa";

  const MUTED = "#a1a1aa";

  const EMOJI_SIZE = 100;

  const FACE_SIZE = 52;

  const PHASE_SIZE = 30;

  const TITLE = { leading: 1.03 } as const;

  interface Props {
    card: PublicLinkOgStoryCard;
  }

  const { card }: Props = $props();

  const statusGap = $derived(card.people.faces.length > 0 ? 22 : 0);
</script>

<div
  style="display: flex; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <PublicLinkOgHeader header={card.header} />
    <div
      style="display: flex; flex-shrink: 0; height: 68px; margin-left: 40px; padding: 0 28px 0 22px; align-items: center; border-radius: 14px; background-color: {PAPER}; color: {INK}; transform: rotate(-3deg);"
    >
      <BookOpenText size={36} color={INK} strokeWidth={2.25} />
      <div
        style="display: flex; margin-left: 14px; font-size: 28px; font-weight: 600; line-height: 1; letter-spacing: 3px; text-transform: uppercase;"
      >
        {card.stamp}
      </div>
    </div>
  </div>
  <div
    style="display: flex; flex-grow: 1; flex-direction: column; justify-content: center; padding: 24px 0;"
  >
    <div style="display: flex; align-items: flex-start;">
      {#if card.emoji !== null}
        <div
          style="display: flex; width: {STORY_OG_EMOJI_BOX}px; height: {STORY_OG_EMOJI_BOX}px; flex-shrink: 0; margin-right: {STORY_OG_EMOJI_GAP}px; align-items: center; justify-content: center; font-size: {EMOJI_SIZE}px; line-height: 1;"
          data-og-story-emoji=""
        >
          {card.emoji}
        </div>
      {/if}
      <div
        style="display: flex; min-width: 0; flex-grow: 1; flex-basis: 0; flex-direction: column;"
      >
        <div
          style="display: block; width: {card.title.width}px; font-size: {card.title.size}px; font-weight: 600; line-height: {TITLE.leading}; letter-spacing: {card.title.size * card.title.tracking}px; line-clamp: {card.title.lines};"
        >
          {card.title.text}
        </div>
        {#if card.stands !== null}
          <div
            style="display: block; margin-top: 24px; font-size: 32px; font-weight: 400; line-height: 1.3; color: {MUTED}; line-clamp: 2;"
          >
            {card.stands}
          </div>
        {/if}
      </div>
    </div>
  </div>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <div style="display: flex; min-width: 0; align-items: center;">
      <OgFaceStack faces={card.people.faces} size={FACE_SIZE} />
      <div style="display: flex; min-width: 0; margin-left: {statusGap}px; align-items: center;">
        <PublicLinkOgPhase phase={card.status.phase} size={PHASE_SIZE} color={card.status.tone} />
        <div
          style="display: block; min-width: 0; margin-left: 12px; font-size: 28px; font-weight: 600; line-height: 1.2; color: {card.status.tone}; line-clamp: 1;"
        >
          {card.status.label}
        </div>
      </div>
    </div>
    <OgWordmark height={30} />
  </div>
</div>
