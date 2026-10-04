<script lang="ts">
  import type { ConnectCard, ConnectCardTitleSize } from "./connectTypes";
  import { OG_IMAGE_HEIGHT } from "$lib/constants";
  import { MARK_DOT_RADIUS, MARK_HEIGHT } from "$lib/markDots";
  import ConnectOgAuthor from "./ConnectOgAuthor.svelte";
  import ConnectOgHeader from "./ConnectOgHeader.svelte";
  import OgFace from "./OgFace.svelte";
  import OgWordmark from "./OgWordmark.svelte";

  const MARK_SCALE = 5;

  const MARK_LEFT = 616;

  const MARK_TOP = (OG_IMAGE_HEIGHT - MARK_HEIGHT * MARK_SCALE) / 2;

  const DOT_SIZE = MARK_DOT_RADIUS * 2 * MARK_SCALE;

  const RING_WIDTH = 4;

  const FOOTER_WIDTH = 548;

  const FACT_DOT_SIZE = 5;

  const ACCENT_DOT_SIZE = 10;

  const TITLE_TYPE = {
    display: { size: 64, weight: 600, leading: 1.05, tracking: -1.9, lines: 3 },
    headline: { size: 54, weight: 600, leading: 1.08, tracking: -1.6, lines: 3 },
    quote: { size: 42, weight: 500, leading: 1.22, tracking: -0.8, lines: 4 },
  } as const satisfies Record<ConnectCardTitleSize, Record<string, number>>;

  interface Props {
    card: ConnectCard;
  }

  const { card }: Props = $props();

  const title = $derived(TITLE_TYPE[card.titleSize]);
  const dots = $derived(
    card.dots.map((dot) => ({
      ...dot,
      left: MARK_LEFT + (dot.x - MARK_DOT_RADIUS) * MARK_SCALE,
      top: MARK_TOP + (dot.y - MARK_DOT_RADIUS) * MARK_SCALE,
    })),
  );
</script>

<div
  style="display: flex; position: relative; width: 1200px; height: 630px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  {#each dots as dot (dot.key)}
    <div
      style="display: flex; position: absolute; left: {dot.left}px; top: {dot.top}px; width: {DOT_SIZE}px; height: {DOT_SIZE}px;"
    >
      {#if dot.face === null}
        <div
          style="display: flex; width: {DOT_SIZE}px; height: {DOT_SIZE}px; border-radius: 9999px; border: {RING_WIDTH}px solid #3f3f46;"
        ></div>
      {:else}
        <OgFace face={dot.face} size={DOT_SIZE} accent={dot.accent} />
      {/if}
    </div>
  {/each}
  <div
    style="display: flex; position: absolute; left: 72px; top: 64px; width: 500px; height: 510px; flex-direction: column;"
  >
    <ConnectOgHeader header={card.header} />
    <div
      style="display: flex; flex-grow: 1; flex-direction: column; justify-content: center; padding: 24px 0;"
    >
      {#if card.context !== null}
        <div
          style="display: block; margin-bottom: 18px; font-size: 24px; font-weight: 500; line-height: 1.3; color: #a1a1aa; line-clamp: 1;"
        >
          {card.context}
        </div>
      {/if}
      <div
        style="display: block; font-size: {title.size}px; font-weight: {title.weight}; line-height: {title.leading}; letter-spacing: {title.tracking}px; line-clamp: {title.lines};"
      >
        {card.title}
      </div>
      {#if card.author !== null}
        <ConnectOgAuthor author={card.author} />
      {/if}
      {#if card.body !== null}
        <div
          style="display: block; margin-top: {card.author === null ? 24 : 18}px; font-size: 26px; font-weight: 400; line-height: 1.35; color: #a1a1aa; line-clamp: 2;"
        >
          {card.body}
        </div>
      {/if}
    </div>
    <div
      style="display: flex; width: {FOOTER_WIDTH}px; align-items: center; justify-content: space-between;"
    >
      <OgWordmark height={28} />
      <div style="display: flex; align-items: center; font-size: 22px; font-weight: 500;">
        {#each card.facts as fact, index (fact.text)}
          {#if index > 0}
            <div
              style="display: flex; width: {FACT_DOT_SIZE}px; height: {FACT_DOT_SIZE}px; margin: 0 12px; border-radius: 9999px; background-color: #52525b;"
            ></div>
          {/if}
          {#if fact.accent}
            <div
              style="display: flex; width: {ACCENT_DOT_SIZE}px; height: {ACCENT_DOT_SIZE}px; margin-right: 9px; border-radius: 9999px; background-color: #9068f7;"
            ></div>
          {/if}
          <div style="display: flex; color: {fact.accent ? '#b69cfb' : '#a1a1aa'};">
            {fact.text}
          </div>
        {/each}
      </div>
    </div>
  </div>
</div>
