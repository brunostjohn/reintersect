import type { Node } from "@tiptap/pm/model";
import type { ImageLinkAdapter } from "#svelte/nodes/image/types.ts";
import { m } from "@reintersect/copy/messages";
import { MediaPlaceholder } from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { createEditorEventScheduler } from "#svelte/editorState/editorEventScheduler.ts";
import {
  continuePasteScroll,
  scrollSelectionAfterLayout,
} from "#svelte/editorState/scrollCaretIntoView.ts";
import { selectAfterBlock } from "#svelte/editorState/selectAfterBlock.ts";
import { loadImageLink, parseImageLink } from "#svelte/nodes/image/pasteLinks.ts";

interface PasteImageLinksOptions {
  adapter?: ImageLinkAdapter;
}

interface PreviewHint {
  position: number;
  token: symbol;
}

const previewHintKey = new PluginKey<DecorationSet>("mediaPreviewHint");

export const PasteImageLinks = Extension.create<PasteImageLinksOptions>({
  name: "pasteImageLinks",
  priority: 1120,
  addOptions: () => ({}),
  addExtensions: () => [
    MediaPlaceholder.extend({
      addNodeView: () => () => {
        const dom = document.createElement("div");
        dom.className = "flex items-center gap-2 py-1 text-sm font-normal text-muted-foreground";
        dom.setAttribute("role", "status");
        dom.setAttribute("aria-label", m.editor_media_loading_label());
        const spinner = document.createElement("span");
        spinner.className =
          "size-3.5 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin";
        spinner.setAttribute("aria-hidden", "true");
        dom.append(spinner, m.editor_media_loading());
        return { dom };
      },
    }),
  ],

  addProseMirrorPlugins() {
    const { editor } = this;
    const { adapter } = this.options;
    const keyboard = { shift: false };
    const active = new Map<Node, AbortController>();
    const hintTimers = new Set<ReturnType<typeof setTimeout>>();
    const scheduler = createEditorEventScheduler(() => {
      if (editor.isDestroyed) return;
      const pending = new Set<Node>();
      editor.state.doc.descendants((node) => {
        if (node.type.name === "mediaPlaceholder") pending.add(node);
      });
      active.forEach((controller, node) => {
        if (pending.has(node)) return;
        controller.abort();
        active.delete(node);
      });
      pending.forEach((node) => {
        if (active.has(node)) return;
        const controller = new AbortController();
        active.set(node, controller);
        const url = node.attrs.url as string;
        const target = parseImageLink(url);
        const resolve = async () => {
          const src =
            target?.src ?? (target ? await adapter?.resolveGif(url, controller.signal) : null);
          return src && (await loadImageLink(src, controller.signal)) ? src : null;
        };
        const finish = (src: string | null) => {
          if (editor.isDestroyed || controller.signal.aborted) return;
          const positions: number[] = [];
          editor.state.doc.descendants((current, offset) => {
            if (current === node) positions.push(offset);
          });
          const [position] = positions;
          if (position === undefined) return;
          const { schema, selection } = editor.state;
          const marks =
            target && schema.marks.link ? [schema.marks.link.create({ href: url })] : [];
          const replacement = src
            ? schema.nodes.image.create({ src })
            : schema.nodes.paragraph.create(
                null,
                schema.text(url || m.editor_media_preview_unavailable(), marks),
              );
          const caretFollows =
            selection.empty &&
            selection.$from.depth > 0 &&
            positions.some((from) => selection.$from.before() === from + node.nodeSize);
          const tr = editor.state.tr.setMeta("addToHistory", false);
          positions
            .slice()
            .reverse()
            .forEach((from) => {
              tr.replaceWith(from, from + node.nodeSize, replacement);
            });
          const token = Symbol();
          if (!src)
            tr.setMeta(previewHintKey, { position: position + replacement.nodeSize - 1, token });
          editor.view.dispatch(tr);
          if (caretFollows) continuePasteScroll(editor);
          if (!src) {
            const timer = setTimeout(() => {
              hintTimers.delete(timer);
              if (!editor.isDestroyed)
                editor.view.dispatch(editor.state.tr.setMeta(previewHintKey, token));
            }, 4000);
            hintTimers.add(timer);
          }
          try {
            if (target)
              adapter?.onOutcome?.({
                source: target.source,
                result: src ? "inserted" : "fallback",
              });
          } catch {}
        };
        void resolve().then(finish, () => finish(null));
      });
    });
    editor.on("destroy", () => {
      scheduler.dispose();
      active.forEach((controller) => {
        controller.abort();
      });
      hintTimers.forEach(clearTimeout);
    });

    return [
      new Plugin<DecorationSet>({
        key: previewHintKey,
        view: () => {
          scheduler.schedule();
          return { update: scheduler.schedule };
        },
        state: {
          init: () => DecorationSet.empty,
          apply(tr, decorations) {
            const mapped = decorations.map(tr.mapping, tr.doc);
            const meta = tr.getMeta(previewHintKey) as PreviewHint | symbol | undefined;
            if (!meta) return mapped;
            if (typeof meta === "symbol")
              return mapped.remove(
                mapped.find(undefined, undefined, (spec) => spec.token === meta),
              );
            return mapped.add(tr.doc, [
              Decoration.widget(
                meta.position,
                () => {
                  const hint = document.createElement("span");
                  hint.className = "ml-2 text-xs font-normal text-muted-foreground";
                  hint.textContent = m.editor_media_preview_unavailable();
                  hint.setAttribute("role", "status");
                  return hint;
                },
                { token: meta.token, side: -1, marks: [] },
              ),
            ]);
          },
        },
        props: {
          decorations: (state) => previewHintKey.getState(state),
          handleKeyDown: (_view, event) => {
            keyboard.shift = event.shiftKey;
            return false;
          },
          handleDOMEvents: {
            keyup: (_view, event) => {
              keyboard.shift = event.shiftKey;
              return false;
            },
            blur: () => {
              keyboard.shift = false;
              return false;
            },
          },
          handlePaste(view, event, slice) {
            const { schema, selection } = view.state;
            if (
              keyboard.shift ||
              !editor.isEditable ||
              !schema.nodes.image ||
              selection.$from.parent.type.spec.code ||
              (view.state.storedMarks ?? selection.$from.marks()).some(
                (mark) => mark.type.spec.code,
              )
            )
              return false;
            if (
              event.clipboardData?.files?.length ||
              slice.content.content.some((node) => !(node.isText || node.isTextblock))
            )
              return false;

            const text = event.clipboardData?.getData("text/plain") ?? "";
            const target = parseImageLink(text);
            if (!(target && (target.src || adapter))) return false;

            const html = event.clipboardData?.getData("text/html");
            if (html) {
              const { body } = new DOMParser().parseFromString(html, "text/html");
              const anchor = body.querySelector("a");
              if (
                body.textContent !== text ||
                body.querySelector("img") ||
                (anchor && anchor.href !== text)
              )
                return false;
            }

            const original = schema.nodes.mediaPlaceholder.create({ url: text });
            const tr = closeHistory(view.state.tr).replaceSelectionWith(original, false);
            const inserted = { from: -1 };
            tr.doc.descendants((node, pos) => {
              if (node === original) inserted.from = pos;
            });
            if (inserted.from < 0) return false;
            selectAfterBlock(tr, inserted.from + original.nodeSize);
            tr.setStoredMarks([]);
            event.preventDefault();
            view.dispatch(tr);
            view.dispatch(closeHistory(view.state.tr));
            scrollSelectionAfterLayout(editor);
            return true;
          },
        },
      }),
    ];
  },
});
