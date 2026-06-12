import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import { createRender } from "@humanspeak/svelte-render";
import InteractiveCodeBlock from "@/svelte/nodes/codeBlock/InteractiveCodeBlock.svelte";
import { InteractiveFile } from "@/svelte/nodes/file";
import { InteractiveImage } from "@/svelte/nodes/image";

interface NodeOptions {
  node: Record<string, any>;
}

export const interactiveNodeRenderers: Record<
  string,
  (options: NodeOptions) => ComponentRenderConfig
> = {
  image: ({ node }: NodeOptions) => createRender(InteractiveImage, { ...node.attrs }),
  codeBlock: ({ node }: NodeOptions) =>
    createRender(InteractiveCodeBlock, {
      language: node.attrs?.language || null,
      content: node.content.content[0]?.text ?? "",
    }),
  file: ({ node }: NodeOptions) =>
    createRender(InteractiveFile, {
      ...node.attrs,
    }),
};
