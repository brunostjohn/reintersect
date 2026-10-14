<script lang="ts">
  import type { PublicLinkOgMessageCard } from "./publicLinkTypes";
  import OgFace from "./OgFace.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";

  const FACE_SIZE = 104;

  const TEXT = { leading: 1.16, tracking: -0.022, lines: 4 } as const;

  interface Props {
    card: PublicLinkOgMessageCard;
  }

  const { card }: Props = $props();

  const textWrap = $derived(card.text.balance ? "balance" : "wrap");
  const [face] = $derived(card.people.faces);
</script>

<div
  style="display: flex; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  <PublicLinkOgHeader header={card.header} />
  <div style="display: flex; flex-grow: 1; align-items: center; padding: 24px 0;">
    <div style="display: flex; min-width: 0; flex-grow: 1; align-items: flex-start;">
      {#if face}
        <div style="display: flex; flex-shrink: 0;" data-og-message-face="">
          <OgFace {face} size={FACE_SIZE} accent={false} />
        </div>
      {/if}
      <div
        style="display: flex; min-width: 0; flex-grow: 1; flex-basis: 0; margin-left: {face ? 36 : 0}px; flex-direction: column;"
      >
        <div
          style="display: block; font-size: 34px; font-weight: 600; line-height: 1.2; letter-spacing: -0.6px; color: #a1a1aa; line-clamp: 1;"
          data-og-message-author=""
        >
          {card.people.label}
        </div>
        <div
          style="display: block; margin-top: 14px; font-size: {card.text.size}px; font-weight: 500; line-height: {TEXT.leading}; letter-spacing: {card.text.size * TEXT.tracking}px; text-wrap: {textWrap}; line-clamp: {TEXT.lines};"
        >
          {card.text.text}
        </div>
      </div>
    </div>
  </div>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <div
      style="display: block; min-width: 0; flex-grow: 1; flex-basis: 0; margin-right: 40px; font-size: 26px; font-weight: 500; line-height: 1.2; color: #a1a1aa; line-clamp: 1;"
    >
      {card.context ?? ""}
    </div>
    <OgWordmark height={30} />
  </div>
</div>
