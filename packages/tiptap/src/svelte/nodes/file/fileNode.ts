import type { FileOptions as BaseFileOptions } from "#isomorphic/index.ts";
import type { Contexts } from "#lib/svelte/index.ts";
import { File as FileBase } from "#isomorphic/index.ts";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import FileNodeView from "./components/FileNodeView.svelte";

export type { ReplaceFileOptions, SetFileOptions } from "#isomorphic/index.ts";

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
