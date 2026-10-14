<script lang="ts">
  import type { PublicLinkOgOutcomeCard } from "./publicLinkTypes";
  import OgFaceStack from "./OgFaceStack.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";
  import PublicLinkOgPhase from "./PublicLinkOgPhase.svelte";

  const INK = "#09090b";

  const PAPER = "#fafafa";

  const MUTED = "#a1a1aa";

  const FACE_SIZE = 52;

  const TITLE = { leading: 1.05, tracking: -0.03, lines: 2 } as const;

  interface Props {
    card: PublicLinkOgOutcomeCard;
  }

  const { card }: Props = $props();

  const titleWrap = $derived(card.title.balance ? "balance" : "wrap");
  const lineTone = $derived(card.line?.agreed ? card.status.tone : MUTED);
</script>

<div
  style="display: flex; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <PublicLinkOgHeader header={card.header} />
    <div
      style="display: flex; flex-shrink: 0; max-width: 460px; height: 68px; margin-left: 40px; padding: 0 28px 0 22px; align-items: center; border-radius: 14px; background-color: {PAPER}; color: {INK}; transform: rotate(-3deg);"
    >
      <PublicLinkOgPhase phase={card.status.phase} size={36} color={INK} />
      <div
        style="display: block; min-width: 0; margin-left: 14px; font-size: 28px; font-weight: 600; line-height: 1.2; letter-spacing: 3px; text-transform: uppercase; line-clamp: 1;"
      >
        {card.status.label}
      </div>
    </div>
  </div>
  <div
    style="display: flex; flex-grow: 1; flex-direction: column; justify-content: center; padding: 24px 0;"
  >
    <div
      style="display: block; width: 100%; font-size: {card.title.size}px; font-weight: 600; line-height: {TITLE.leading}; letter-spacing: {card.title.size * TITLE.tracking}px; text-wrap: {titleWrap}; line-clamp: {TITLE.lines};"
    >
      {card.title.text}
    </div>
    {#if card.line !== null}
      <div style="display: flex; margin-top: 32px;">
        <div
          style="display: flex; flex-shrink: 0; width: 6px; border-radius: 3px; background-color: {lineTone};"
        ></div>
        <div
          style="display: flex; min-width: 0; flex-grow: 1; flex-basis: 0; margin-left: 26px; flex-direction: column;"
        >
          <div
            style="display: block; font-size: 22px; font-weight: 600; line-height: 1.2; letter-spacing: 2.4px; text-transform: uppercase; color: {lineTone};"
          >
            {card.line.label}
          </div>
          <div
            style="display: block; margin-top: 10px; font-size: 36px; font-weight: 500; line-height: 1.28; color: #e4e4e7; line-clamp: 3;"
          >
            {card.line.text}
          </div>
        </div>
      </div>
    {/if}
  </div>
  <div style="display: flex; align-items: center; justify-content: space-between;">
    <div style="display: flex; min-width: 0; align-items: center;">
      <OgFaceStack faces={card.people.faces} size={FACE_SIZE} />
      {#if card.people.label !== null}
        <div
          style="display: block; min-width: 0; margin-left: 20px; font-size: 26px; font-weight: 500; line-height: 1.2; color: {MUTED}; line-clamp: 1;"
        >
          {card.people.label}
        </div>
      {/if}
    </div>
    <OgWordmark height={30} />
  </div>
</div>
