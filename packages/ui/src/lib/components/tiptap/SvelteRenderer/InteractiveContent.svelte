<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "$lib/components/tiptap";
  import { renderToSvelteComponent } from "./svelteStaticRenderer";
  import { getAllContexts } from "svelte";
  import type { ExtensionType, ExtensionConfig } from "../extensions";
  import { getExtensions } from "../extensions";
  import { Render } from "@humanspeak/svelte-render";
  import "../tiptap.css";

  interface props {
    content: JSONContent | null;
    type: ExtensionType;
    config: ExtensionConfig;
    class?: string;
  }

  let { content, type, config, class: className }: props = $props();

  const renderer = $derived(
    renderToSvelteComponent({
      content,
      type,
      extensions: getExtensions(type, getAllContexts(), {
        editable: false,
        ...config,
      }),
      options: {
        editable: false,
        ...config,
      },
    })
  );
</script>

<div class="tiptapEditor tiptap ProseMirror empty-p-line-breaks {className}">
  <Render of={renderer} />
</div>
