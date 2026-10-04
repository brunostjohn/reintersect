<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { emojiFallbacks } from "./emojiFallbacks";
  import { useStaticDocument } from "./useStaticDocument.svelte";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    content: JSONContent;
    type: PresetType;
    config: PresetConfig;
    memoKey: string;
  }

  let { content, type, config, memoKey, class: className, ...rest }: Props = $props();

  const readOnlyConfig = $derived({ editable: false, ...config });

  const staticDocument = useStaticDocument(() => ({
    content,
    type,
    config: readOnlyConfig,
    memoKey,
  }));

  const contentClass = $derived(
    tiptapContentClass({ className, compactProse: config.compactProse, contentType: type }),
  );
</script>

<div {...rest} class={contentClass} {@attach emojiFallbacks}>
  {@html staticDocument.html}
</div>
