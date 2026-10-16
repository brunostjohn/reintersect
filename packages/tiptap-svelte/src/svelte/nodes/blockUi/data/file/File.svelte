<script lang="ts">
  import type { FileAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import Download from "@lucide/svelte/icons/download";
  import { m } from "@reintersect/copy/messages";
  import { fileTypeTag, formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { FileTypeIcon } from "@reintersect/ui/file-type-icon";
  import { cn } from "@reintersect/ui/utils";
  import { useContentHydration } from "#svelte/adapters/contentHydration.svelte.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import BlockUiTitleLink from "#svelte/nodes/blockUi/primitives/BlockUiTitleLink.svelte";
  import { TILE_SURFACE_CLASS } from "#svelte/nodes/blockUi/primitives/tones.ts";
  import { BLOCK_UI_TYPE } from "#svelte/nodes/blockUi/primitives/visual.ts";

  interface Props {
    attrs: Pick<FileAttrs, "name" | "href" | "sizeBytes" | "mimeType">;
  }

  const { attrs }: Props = $props();

  const hydration = useContentHydration();

  const tag = $derived(fileTypeTag({ name: attrs.name, mimeType: attrs.mimeType }));
  const size = $derived(
    attrs.sizeBytes === undefined
      ? undefined
      : formatBlockNumber({ value: attrs.sizeBytes, format: "bytes", hydrated: hydration.current })
          .text,
  );
</script>

<div
  class={cn(
    "notiptap flex min-w-0 items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-foreground/[0.07] [@media(pointer:coarse)]:min-h-11",
    TILE_SURFACE_CLASS,
  )}
  data-type="uiFile"
>
  <FileTypeIcon fileName={attrs.name} mimeType={attrs.mimeType} size={20} />
  <div class="flex min-w-0 flex-1 flex-col">
    <div class={cn(BLOCK_UI_TYPE.label, "min-w-0 text-foreground")}>
      <BlockUiTitleLink
        href={attrs.href}
        text={attrs.name}
        label="{m.common_actions_download_file({ fileName: attrs.name })} {m.common_a11y_opens_in_new_tab()}"
        cue={false}
      >
        <BlockUiLabel labelRole="title" text={attrs.name} />
      </BlockUiTitleLink>
    </div>
    {#if tag !== undefined || size !== undefined}
      <span class={cn(BLOCK_UI_TYPE.meta, "flex min-w-0 flex-wrap items-center gap-x-1.5")}>
        {#if tag !== undefined}
          <span class="font-medium" data-file-tag>{tag}</span>
        {/if}
        {#if size !== undefined}
          <span class="tabular-nums">{size}</span>
        {/if}
      </span>
    {/if}
  </div>
  <Download class="size-4 shrink-0 text-tone-neutral" aria-hidden="true" />
</div>
