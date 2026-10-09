<script lang="ts">
  import type { PublicLinkOgChatCard } from "./publicLinkTypes";
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import OgFaceStack from "./OgFaceStack.svelte";
  import OgWordmark from "./OgWordmark.svelte";
  import PublicLinkOgHeader from "./PublicLinkOgHeader.svelte";

  const BLOBATAR_SIZE = 232;

  const FACE_SIZE = 52;

  const RIBBON = { height: 54, notch: 22, depth: 14 } as const;

  const INK = "#09090b";

  interface Props {
    card: PublicLinkOgChatCard;
  }

  const { card }: Props = $props();

  const notchPoints = $derived(
    `0,0 ${RIBBON.notch},0 ${RIBBON.notch - RIBBON.depth},${RIBBON.height / 2} ${RIBBON.notch},${RIBBON.height} 0,${RIBBON.height}`,
  );
</script>

<div
  style="display: flex; position: relative; flex-direction: column; width: 1200px; height: 630px; padding: 56px 72px; background-color: #09090b; color: #fafafa; font-family: Geist;"
>
  <PublicLinkOgHeader header={card.header} />
  <div style="display: flex; margin-top: 20px; flex-direction: column; align-items: flex-end;">
    <div
      style="display: block; max-width: 800px; padding: 30px 46px; border-radius: 52px; background-color: #27272a; font-size: 44px; font-weight: 500; line-height: 1.26; letter-spacing: -0.9px; line-clamp: 3;"
    >
      {card.prompt}
    </div>
    <div style="display: flex; margin-top: -24px; margin-right: 32px;">
      <OgFaceStack faces={card.people.faces} size={FACE_SIZE} />
    </div>
  </div>
  <div style="display: flex; position: absolute; left: 60px; bottom: 44px; align-items: center;">
    <BlobatarAvatar
      id={card.agent.seed}
      style="display: flex; width: {BLOBATAR_SIZE}px; height: {BLOBATAR_SIZE}px; flex-shrink: 0;"
    />
    <div style="display: flex; margin-left: 20px; flex-direction: column; align-items: flex-start;">
      <div
        style="display: block; max-width: 560px; font-size: 56px; font-weight: 600; line-height: 1.1; letter-spacing: -1.7px; line-clamp: 1;"
      >
        {card.agent.label}
      </div>
      {#if card.steps !== null}
        <div style="display: flex; margin-top: 18px;">
          <div
            style="display: flex; height: {RIBBON.height}px; padding: 0 12px 0 22px; align-items: center; background-color: {card.agent.accent}; color: {INK}; font-size: 28px; font-weight: 600; line-height: 1;"
          >
            {card.steps}
          </div>
          <svg
            width={RIBBON.notch}
            height={RIBBON.height}
            viewBox="0 0 {RIBBON.notch} {RIBBON.height}"
            aria-hidden="true"
            xmlns="http://www.w3.org/2000/svg"
          >
            <polygon points={notchPoints} fill={card.agent.accent} />
          </svg>
        </div>
      {/if}
    </div>
  </div>
  <div style="display: flex; position: absolute; right: 72px; bottom: 56px;">
    <OgWordmark height={30} />
  </div>
</div>
