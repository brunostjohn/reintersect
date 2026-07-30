<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
  import { Render } from "@humanspeak/svelte-render";
  import { getAllContexts } from "svelte";
  import { getPresetExtensions } from "#svelte/editor/presets/index.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { renderToSvelteComponent } from "./svelteStaticRenderer";

  interface Props {
    content: JSONContent | null;
    type: PresetType;
    config: PresetConfig;
    class?: string;
  }

  const { content, type, config, class: className }: Props = $props();

  const renderer = $derived(
    content
      ? renderToSvelteComponent({
          content,
          type,
          extensions: getPresetExtensions(type, getAllContexts(), {
            editable: false,
            ...config,
          }),
          options: {
            editable: false,
            ...config,
          },
        })
      : null,
  );
</script>

<div
  class={tiptapContentClass({ className, compactProse: config.compactProse, contentType: type })}
>
  {#if renderer}
    <Render of={renderer} />
  {/if}
</div>
