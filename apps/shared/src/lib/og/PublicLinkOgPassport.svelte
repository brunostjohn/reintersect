<script lang="ts">
  import type { PublicLinkOgPassportCard } from "./publicLinkTypes";
  import OgFace from "./OgFace.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";
  import { PASSPORT_OG_MAP_SIZE } from "./passportOgMap";

  const YOURS = "#9068f7";

  const COLUMN_WIDTH = 540;

  const MAP = { left: 640, top: 40 } as const;

  const FACE_SIZE = 88;

  const FACE_OFFSET = (PASSPORT_OG_MAP_SIZE - FACE_SIZE) / 2;

  const TITLE = { leading: 1, tracking: -0.035, lines: 3 } as const;

  interface Props {
    card: PublicLinkOgPassportCard;
  }

  const { card }: Props = $props();

  const titleWrap = $derived(card.title.balance ? "balance" : "wrap");
</script>

<div
  style="display: flex; position: relative; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  <div style="display: flex; width: {COLUMN_WIDTH}px;">
    <PublicLinkOgHeader header={card.header} />
  </div>
  <div
    style="display: flex; width: {COLUMN_WIDTH}px; flex-grow: 1; flex-direction: column; justify-content: center;"
  >
    <div
      style="display: flex; font-size: 24px; font-weight: 600; line-height: 1; letter-spacing: 3px; text-transform: uppercase; color: {YOURS};"
    >
      {card.stamp}
    </div>
    <div
      style="display: block; margin-top: 20px; font-size: {card.title.size}px; font-weight: 600; line-height: {TITLE.leading}; letter-spacing: {card.title.size * TITLE.tracking}px; text-wrap: {titleWrap}; line-clamp: {TITLE.lines};"
    >
      {card.title.text}
    </div>
    <div style="display: flex; margin-top: 40px;">
      {#each card.counts as count (count.key)}
        <div style="display: flex; margin-right: 48px; flex-direction: column;">
          <div
            style="display: flex; font-size: 52px; font-weight: 600; line-height: 1; letter-spacing: -1.5px;"
          >
            {count.value}
          </div>
          <div
            style="display: flex; margin-top: 10px; font-size: 24px; font-weight: 500; line-height: 1.2; color: #a1a1aa;"
          >
            {count.label}
          </div>
        </div>
      {/each}
    </div>
  </div>
  <div
    style="display: flex; position: absolute; left: {MAP.left}px; top: {MAP.top}px; width: {PASSPORT_OG_MAP_SIZE}px; height: {PASSPORT_OG_MAP_SIZE}px;"
  >
    <img
      src={card.map}
      alt=""
      width={PASSPORT_OG_MAP_SIZE}
      height={PASSPORT_OG_MAP_SIZE}
      style="width: {PASSPORT_OG_MAP_SIZE}px; height: {PASSPORT_OG_MAP_SIZE}px;"
    >
    {#each card.people.faces as face (face.key)}
      <div style="display: flex; position: absolute; left: {FACE_OFFSET}px; top: {FACE_OFFSET}px;">
        <OgFace {face} size={FACE_SIZE} accent />
      </div>
    {/each}
  </div>
  <div style="display: flex; position: absolute; right: 72px; bottom: 56px;">
    <OgWordmark height={30} />
  </div>
</div>
