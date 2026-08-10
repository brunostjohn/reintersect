import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import { createRender } from "@humanspeak/svelte-render";
import InteractiveCodeBlock from "#svelte/nodes/codeBlock/InteractiveCodeBlock.svelte";
import FileNodeChooser from "#svelte/nodes/file/components/FileNodeChooser.svelte";
import ImageNode from "#svelte/nodes/image/components/ImageNode.svelte";
import MentionNode from "#svelte/nodes/mention/MentionNode.svelte";

interface NodeOptions {
  node: Record<string, any>;
}

export const interactiveNodeRenderers: Record<
  string,
  (options: NodeOptions) => ComponentRenderConfig
> = {
  image: ({ node }: NodeOptions) => createRender(ImageNode, { ...node.attrs }),
  codeBlock: ({ node }: NodeOptions) =>
    createRender(InteractiveCodeBlock, {
      language: node.attrs?.language || null,
      content: node.content.content[0]?.text ?? "",
    }),
  file: ({ node }: NodeOptions) =>
    createRender(FileNodeChooser, {
      ...node.attrs,
    }),
  mention: ({ node }: NodeOptions) =>
    createRender(MentionNode, {
      ...node.attrs,
    }),
};
