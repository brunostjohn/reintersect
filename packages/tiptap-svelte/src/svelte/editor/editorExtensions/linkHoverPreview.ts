import type { EditorView } from "@tiptap/pm/view";
import type { ComponentProps } from "svelte";
import type { Contexts } from "#lib/svelte/index.ts";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { on } from "svelte/events";
import LinkPreviewHost from "#svelte/nodes/linkPreview/LinkPreviewHost.svelte";
import { SvelteRenderer } from "#svelte/SvelteRenderer.svelte.ts";
import { useSuggestionState } from "./suggestionState.svelte";

interface LinkHoverPreviewOptions {
  contexts: Contexts;
}

const linkHoverPreviewKey = new PluginKey("linkHoverPreview");

interface LinkHoverPreviewHost {
  destroyed: boolean;
  removeKeydown: () => void;
  renderer?: SvelteRenderer<typeof LinkPreviewHost, ComponentProps<typeof LinkPreviewHost>>;
}

const selectionInside = (view: EditorView, anchor: HTMLAnchorElement) =>
  anchor.contains(view.domAtPos(view.state.selection.head).node);

export const LinkHoverPreview = Extension.create<LinkHoverPreviewOptions>({
  name: "linkHoverPreview",
  addOptions: () => ({ contexts: new Map() }),

  addProseMirrorPlugins() {
    const { editor } = this;
    const { contexts } = this.options;
    const suggestionState = useSuggestionState();

    const suppressed = (view: EditorView, anchor: HTMLAnchorElement) =>
      suggestionState.checkOpenByPrefix(editor.storage.editorId?.id ?? "") ||
      selectionInside(view, anchor);

    return [
      new Plugin({
        key: linkHoverPreviewKey,
        view(view) {
          const host: LinkHoverPreviewHost = { destroyed: false, removeKeydown: () => {} };

          queueMicrotask(() => {
            if (host.destroyed) return;

            host.renderer = new SvelteRenderer<
              typeof LinkPreviewHost,
              ComponentProps<typeof LinkPreviewHost>
            >(LinkPreviewHost, {
              element: document.createElement("div"),
              props: { root: view.dom, canOpen: (anchor) => !suppressed(view, anchor) },
              context: contexts,
            });
            host.removeKeydown = on(view.dom, "keydown", host.renderer.component.controller.close);
          });

          return {
            update(next) {
              queueMicrotask(() => {
                if (host.destroyed) return;

                const controller = host.renderer?.component.controller;
                const anchor = controller?.anchor;

                if (!(controller && anchor)) return;
                if (!anchor.isConnected || (controller.hover.open && suppressed(next, anchor)))
                  controller.close();
              });
            },
            destroy() {
              host.destroyed = true;
              host.removeKeydown();
              host.renderer?.destroy();
            },
          };
        },
      }),
    ];
  },
});
