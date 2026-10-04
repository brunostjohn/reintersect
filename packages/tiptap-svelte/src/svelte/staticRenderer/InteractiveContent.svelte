<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
  import { Render } from "@humanspeak/svelte-render";
  import { getReadOnlyPresetExtensions } from "#svelte/readOnlyPresets/presets.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { emojiFallbacks } from "./emojiFallbacks";
  import { renderToSvelteComponent } from "./svelteStaticRenderer";

  interface Props {
    content: JSONContent | null;
    type: PresetType;
    config: PresetConfig;
    class?: string;
  }

  const { content, type, config, class: className }: Props = $props();

  const readOnlyConfig = $derived({ editable: false, ...config });

  const renderer = $derived(
    content
      ? renderToSvelteComponent({
          content,
          extensions: getReadOnlyPresetExtensions(type, readOnlyConfig),
          options: readOnlyConfig,
        })
      : null,
  );
</script>

<div
  class={tiptapContentClass({ className, compactProse: config.compactProse, contentType: type })}
  {@attach emojiFallbacks}
>
  {#if renderer}
    <Render of={renderer} />
  {/if}
</div>
