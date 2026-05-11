import type {
  Editor,
  MarkConfig,
  MarkViewProps,
  NodeConfig,
  NodeViewProps,
  ParentConfig,
} from "@tiptap/core";
import type { Component, Snippet } from "svelte";

export type Contexts = Map<any, any>;

export interface SvelteNodeOptions<Options = any, Storage = any> {
  component: Component<NodeViewProps>;
  addOptions?: (this: {
    name: string;
    parent: ParentConfig<NodeConfig<Options & { contexts?: Contexts }, Storage>>["addOptions"];
  }) => Partial<Options> | undefined;
}

export interface SvelteMarkOptions<Options = any, Storage = any> {
  component: Component<MarkViewProps>;
  addOptions?: (this: {
    name: string;
    parent: ParentConfig<MarkConfig<Options & { contexts?: Contexts }, Storage>>["addOptions"];
  }) => Partial<Options> | undefined;
}

export interface TiptapNodeViewContext {
  onDragStart: (event: DragEvent) => void;
}

export type ComponentInputProps<T> = Partial<T> & {
  editor: Editor;
  class?: string;
  children?: Snippet;
};
