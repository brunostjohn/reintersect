<script lang="ts">
  import type { PublicLinkOgDecisionCard } from "./publicLinkTypes";
  import Gavel from "@lucide/svelte/icons/gavel";
  import Quote from "@lucide/svelte/icons/quote";
  import OgFaceStack from "./OgFaceStack.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";

  const INK = "#09090b";

  const PAPER = "#fafafa";

  const QUOTE_COLOR = "#52525b";

  const FACE_SIZE = 52;

  const TITLE = { leading: 1.04, tracking: -0.03, lines: 3 } as const;

  interface Props {
    card: PublicLinkOgDecisionCard;
  }

  const { card }: Props = $props();

  const titleWrap = $derived(card.title.balance ? "balance" : "wrap");
</script>

<div
  style="display: flex; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <PublicLinkOgHeader header={card.header} />
    <div
      style="display: flex; flex-shrink: 0; height: 68px; margin-left: 40px; padding: 0 28px 0 22px; align-items: center; border-radius: 14px; background-color: {PAPER}; color: {INK}; transform: rotate(-3deg);"
    >
      <Gavel size={36} color={INK} strokeWidth={2.25} />
      <div
        style="display: flex; margin-left: 14px; font-size: 28px; font-weight: 600; line-height: 1; letter-spacing: 3px; text-transform: uppercase;"
      >
        {card.stamp}
      </div>
    </div>
  </div>
  <div
    style="display: flex; flex-grow: 1; flex-direction: column; justify-content: center; padding: 28px 0;"
  >
    <div
      style="display: block; width: 100%; font-size: {card.title.size}px; font-weight: 600; line-height: {TITLE.leading}; letter-spacing: {card.title.size * TITLE.tracking}px; text-wrap: {titleWrap}; line-clamp: {TITLE.lines};"
    >
      {card.title.text}
    </div>
    {#if card.summary !== null}
      <div style="display: flex; margin-top: 34px;">
        <div style="display: flex; flex-shrink: 0; margin-top: 2px;">
          <Quote size={48} color={QUOTE_COLOR} fill={QUOTE_COLOR} strokeWidth={1.25} />
        </div>
        <div
          style="display: block; min-width: 0; flex-grow: 1; flex-basis: 0; margin-left: 24px; font-size: 34px; font-weight: 400; line-height: 1.34; color: #d4d4d8; line-clamp: 2;"
        >
          {card.summary}
        </div>
      </div>
    {/if}
  </div>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <div style="display: flex; min-width: 0; align-items: center;">
      <OgFaceStack faces={card.people.faces} size={FACE_SIZE} />
      {#if card.people.label !== null}
        <div
          style="display: block; min-width: 0; margin-left: 20px; font-size: 26px; font-weight: 500; line-height: 1.2; color: #a1a1aa; line-clamp: 1;"
        >
          {card.people.label}
        </div>
      {/if}
    </div>
    <OgWordmark height={30} />
  </div>
</div>
