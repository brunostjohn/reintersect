<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { PresetConfig, PresetType } from "@/svelte/editor/presets";
  import { getAllContexts } from "svelte";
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

<div {...rest} class="tiptapEditor tiptap ProseMirror empty-p-line-breaks {className}">
  {@html staticDocument.html}
</div>
