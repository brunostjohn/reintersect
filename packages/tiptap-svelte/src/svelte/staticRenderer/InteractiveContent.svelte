<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
  import { Render } from "@humanspeak/svelte-render";
  import { Node as ProseMirrorNode } from "@tiptap/pm/model";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { emojiFallbacks } from "./emojiFallbacks";
  import { readOnlyRendererFor } from "./staticRenderCache";
  import { renderToSvelteComponent } from "./svelteStaticRenderer";

  interface Props {
    content: JSONContent | null;
    type: PresetType;
    config: PresetConfig;
    class?: string;
  }

  const { content, type, config, class: className }: Props = $props();

  const readOnlyConfig = $derived({ editable: false, ...config });
  const readOnly = $derived(readOnlyRendererFor({ type, config: readOnlyConfig }));

  const renderer = $derived(
    content
      ? renderToSvelteComponent({
          content: ProseMirrorNode.fromJSON(readOnly.schema, content),
          extensions: readOnly.extensions,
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
