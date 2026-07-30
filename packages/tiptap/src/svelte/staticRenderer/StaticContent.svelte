<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { PresetConfig, PresetType } from "#svelte/editor/presets/index.ts";
  import { getAllContexts } from "svelte";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { useStaticDocument } from "./useStaticDocument.svelte";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    class?: string;
    content: JSONContent;
    type: PresetType;
    config: PresetConfig;
  }

  let { content, type, config, class: className, ...rest }: Props = $props();

  const staticDocument = useStaticDocument(() => ({
    content,
    type,
    contexts: getAllContexts(),
    config: {
      editable: false,
      ...config,
    },
  }));
</script>

<div
  {...rest}
  class={tiptapContentClass({ className, compactProse: config.compactProse, contentType: type })}
>
  {@html staticDocument.html}
</div>
