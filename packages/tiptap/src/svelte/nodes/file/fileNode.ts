import type { FileOptions as BaseFileOptions } from "@/isomorphic";
import type { Contexts } from "@/lib/svelte";
import { File as FileBase } from "@/isomorphic";
import { SvelteNodeViewRenderer } from "@/lib/svelte";
import FileNodeView from "./components/FileNodeView.svelte";

export type { ReplaceFileOptions, SetFileOptions } from "@/isomorphic";

export interface FileOptions extends BaseFileOptions {
  contexts: Contexts;
}

export const File = FileBase.extend<FileOptions>({
  addOptions() {
    const parent = this.parent?.();

    return {
      ...parent,
      inline: parent?.inline ?? true,
      HTMLAttributes: parent?.HTMLAttributes ?? {},
      contexts: new Map(),
    };
  },
  addNodeView() {
    return SvelteNodeViewRenderer(FileNodeView, this.options.contexts);
  },
});
