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

  const contexts = getAllContexts();
  const readOnlyConfig = $derived({ editable: false, ...config });

  const renderer = $derived(
    content
      ? renderToSvelteComponent({
          content,
          type,
          extensions: getPresetExtensions(type, contexts, readOnlyConfig),
          options: readOnlyConfig,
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
