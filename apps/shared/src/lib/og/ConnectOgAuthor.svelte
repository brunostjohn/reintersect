<script lang="ts">
  import type { ConnectCardAuthor } from "./connectTypes";
  import ConnectOgGlyph from "./ConnectOgGlyph.svelte";
  import OgFace from "./OgFace.svelte";

  const FACE_SIZE = 48;

  interface Props {
    author: ConnectCardAuthor;
  }

  const { author }: Props = $props();
</script>

<div style="display: flex; align-items: center; margin-top: 28px;">
  <OgFace face={author.face} size={FACE_SIZE} accent={false} />
  <div
    style="display: block; min-width: 0; flex-shrink: 1; margin-left: 14px; font-size: 26px; font-weight: 500; line-height: 1.25; color: #fafafa; line-clamp: 1;"
  >
    {author.name}
  </div>
  {#if author.chip !== null}
    <div
      style="display: flex; flex-shrink: 0; max-width: 210px; height: 34px; align-items: center; margin-left: 14px; padding: 0 14px; border: 1.5px solid #3f3f46; border-radius: 9999px;"
    >
      {#if author.chip.glyph !== null}
        <div style="display: flex; flex-shrink: 0; margin-right: 8px;">
          <ConnectOgGlyph glyph={author.chip.glyph} size={16} color="#a1a1aa" />
        </div>
      {/if}
      <div
        style="display: block; min-width: 0; font-size: 19px; font-weight: 500; line-height: 1.2; color: #a1a1aa; line-clamp: 1;"
      >
        {author.chip.label}
      </div>
    </div>
  {/if}
</div>
