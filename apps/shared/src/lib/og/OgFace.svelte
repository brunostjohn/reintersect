<script lang="ts">
  import type { RecapCardFace } from "./types";

  const INITIALS_TOP = 44;

  const INITIALS_SIZE = 26;

  const ACCENT_INSET = 9;

  interface Props {
    face: RecapCardFace;
    size: number;
    accent: boolean;
  }

  const { face, size, accent }: Props = $props();

  const inner = $derived(accent ? size - ACCENT_INSET * 2 : size);
  const unit = $derived(inner / 100);
</script>

<div
  style="display: flex; position: relative; width: {size}px; height: {size}px; align-items: center; justify-content: center;"
>
  <div
    style="display: flex; position: relative; width: {inner}px; height: {inner}px; overflow: hidden; border-radius: 9999px; background-color: #27272a;"
  >
    <img
      src={face.src}
      alt=""
      width={inner}
      height={inner}
      style="width: {inner}px; height: {inner}px; object-fit: cover;"
    >
    {#if face.kind === "facehash"}
      <div
        style="display: flex; position: absolute; left: {face.tilt.x * unit}px; top: {(INITIALS_TOP + face.tilt.y) * unit}px; width: {inner}px; justify-content: center; font-size: {INITIALS_SIZE * unit}px; font-weight: 600; line-height: 1; color: #000000;"
      >
        {face.initials}
      </div>
    {/if}
    <div
      style="display: flex; position: absolute; left: 0; top: 0; width: {inner}px; height: {inner}px; border-radius: 9999px; border: 2px solid rgba(255,255,255,0.16);"
    ></div>
  </div>
  {#if accent}
    <div
      style="display: flex; position: absolute; left: 0; top: 0; width: {size}px; height: {size}px; border-radius: 9999px; border: 4px solid #9068f7;"
    ></div>
  {/if}
</div>
