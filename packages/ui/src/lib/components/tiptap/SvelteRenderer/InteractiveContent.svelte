<script lang="ts">
  import type { JSONContent, Mark, Node } from "@tiptap/core";
  import type { ExtensionConfig, ExtensionType } from "$lib/components/tiptap/extensions";
  import { type ComponentRenderConfig, Render } from "@humanspeak/svelte-render";
  import { type Component, getAllContexts } from "svelte";
  import { getExtensions } from "$lib/components/tiptap/extensions";
  import { renderToSvelteComponent } from "$lib/components/tiptap/SvelteRenderer/svelteStaticRenderer";
  import "$lib/components/tiptap/tiptap.css";
  import type { TiptapStaticRendererOptions } from "@tiptap/static-renderer";

  interface Props {
    content: JSONContent | null;
    type: ExtensionType;
    config: ExtensionConfig;
    class?: string;
  }

  const { content, type, config, class: className }: Props = $props();

  const renderer = $derived(
    content
      ? renderToSvelteComponent({
          content,
          type,
          extensions: getExtensions(type, getAllContexts(), {
            editable: false,
            ...config,
          }),
          options: {
            editable: false,
            ...config,
          } as Partial<
            TiptapStaticRendererOptions<
              // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-empty-object-type
              ComponentRenderConfig<Component<any, {}, string>>,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              Mark<any, any>,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              Node<any, any>
            >
          >,
        })
      : null,
  );
</script>

<div class="tiptapEditor tiptap ProseMirror empty-p-line-breaks {className}">
  {#if renderer}
    <Render of={renderer} />
  {/if}
</div>
