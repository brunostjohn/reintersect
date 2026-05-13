<script lang="ts">
  import type { JSONContent, Mark, Node } from "@tiptap/core";
  import type { TiptapStaticRendererOptions } from "@tiptap/static-renderer";
  import type { PresetConfig, PresetType } from "@/svelte/editor/presets";
  import { type ComponentRenderConfig, Render } from "@humanspeak/svelte-render";
  import { type Component, getAllContexts } from "svelte";
  import { getPresetExtensions } from "@/svelte/editor/presets";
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
          } as Partial<
            TiptapStaticRendererOptions<
              // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-empty-object-type
              /** biome-ignore lint/suspicious/noExplicitAny: any is used to match the type of the component */
              ComponentRenderConfig<Component<any, Record<string, unknown>, string>>,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              /** biome-ignore lint/suspicious/noExplicitAny: any is used to match the type of the mark */
              Mark<any, any>,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              /** biome-ignore lint/suspicious/noExplicitAny: any is used to match the type of the node */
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
