import type { Node } from "@tiptap/pm/model";
import type { SvelteRenderConfig } from "./renderSegments";

export interface NodeRendererOptions {
  node: Node;
  children?: SvelteRenderConfig | SvelteRenderConfig[];
}

export type NodeRenderers = Readonly<
  Record<string, (options: NodeRendererOptions) => SvelteRenderConfig>
>;
