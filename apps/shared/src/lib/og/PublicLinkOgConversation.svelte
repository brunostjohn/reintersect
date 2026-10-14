<script lang="ts">
  import type { PublicLinkOgConversationCard } from "./publicLinkTypes";
  import OgFaceStack from "./OgFaceStack.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";
  import PublicLinkOgPhase from "./PublicLinkOgPhase.svelte";

  const FACE_SIZE = 56;

  const TITLE = { leading: 1.03, tracking: -0.032 } as const;

  interface Props {
    card: PublicLinkOgConversationCard;
  }

  const { card }: Props = $props();

  const titleWrap = $derived(card.title.balance ? "balance" : "wrap");
  const titleLines = $derived(card.stands === null ? 3 : 2);
</script>

<div
  style="display: flex; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  <PublicLinkOgHeader header={card.header} />
  <div
    style="display: flex; flex-grow: 1; flex-direction: column; justify-content: center; padding: 24px 0;"
  >
    <div style="display: flex; align-items: center;">
      <PublicLinkOgPhase phase={card.status.phase} size={34} color={card.status.tone} />
      <div
        style="display: block; min-width: 0; margin-left: 14px; font-size: 32px; font-weight: 600; line-height: 1.15; letter-spacing: -0.5px; color: {card.status.tone}; line-clamp: 1;"
      >
        {card.status.label}
      </div>
    </div>
    <div
      style="display: block; width: 100%; margin-top: 22px; font-size: {card.title.size}px; font-weight: 600; line-height: {TITLE.leading}; letter-spacing: {card.title.size * TITLE.tracking}px; text-wrap: {titleWrap}; line-clamp: {titleLines};"
    >
      {card.title.text}
    </div>
    {#if card.stands !== null}
      <div
        style="display: block; margin-top: 24px; font-size: 32px; font-weight: 400; line-height: 1.3; color: #a1a1aa; line-clamp: 2;"
      >
        {card.stands}
      </div>
    {/if}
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
