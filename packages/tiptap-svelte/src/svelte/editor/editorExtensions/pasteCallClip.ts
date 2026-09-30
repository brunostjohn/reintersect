import type { JSONContent } from "@tiptap/core";
import type { Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { ExternalReferenceAdapter } from "#svelte/nodes/externalReference/types.ts";
import {
  CALL_CLIP_ATTRIBUTE,
  type CallClip,
  callClipFallbackContent,
  callClipHref,
  callClipRichContent,
  decodeCallClip,
  isQuoteClipboardHtml,
  QUOTE_CLIPBOARD_SELECTOR,
} from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";
import { resolveCallUrl } from "./callReferenceResolve";

interface PasteCallClipOptions {
  adapter?: ExternalReferenceAdapter;
}

interface TrackedClip {
  readonly from: number;
  readonly to: number;
  readonly original: Fragment;
}

type TrackedClips = ReadonlyMap<symbol, TrackedClip>;

type TrackedClipMeta =
  | { readonly action: "track"; readonly token: symbol; readonly from: number; readonly to: number }
  | { readonly action: "forget"; readonly token: symbol };

interface PlacedRange {
  readonly from: number;
  readonly to: number;
}

export const pastedCallClipKey = new PluginKey<TrackedClips>("pastedCallClips");

const clipboardDocument = (event: ClipboardEvent) =>
  pipe(
    Option.fromNullable(event.clipboardData?.getData("text/html")),
    Option.filter((html) => html.includes(CALL_CLIP_ATTRIBUTE) && typeof DOMParser !== "undefined"),
    Option.map((html) => new DOMParser().parseFromString(html, "text/html")),
  );

const clipsIn = (clipboard: Document) =>
  pipe(
    Array.fromIterable(clipboard.body.querySelectorAll(`[${CALL_CLIP_ATTRIBUTE}]`)),
    Array.map((element) => decodeCallClip(element.getAttribute(CALL_CLIP_ATTRIBUTE) ?? "")),
    Option.all,
    Option.filter(Array.isNonEmptyArray),
  );

const holdsQuoteRoot = (clipboard: Document) =>
  Array.some(
    Array.fromIterable(clipboard.body.querySelectorAll<HTMLElement>(QUOTE_CLIPBOARD_SELECTOR)),
    isQuoteClipboardHtml,
  );

export const readCallClips = (event: ClipboardEvent) =>
  Option.flatMap(clipboardDocument(event), clipsIn);

const supportOf = (schema: ProseMirrorSchema) => ({
  quote: schema.nodes.quote !== undefined,
  blockquote: schema.nodes.blockquote !== undefined,
  externalReference: schema.nodes.externalReference !== undefined,
  link: schema.marks.link !== undefined,
});

const fragmentOf = (schema: ProseMirrorSchema, content: readonly JSONContent[]) =>
  Option.liftThrowable(() =>
    Fragment.fromArray(Array.map(content, (node) => schema.nodeFromJSON(node))),
  )();

const holdsChip = (content: readonly JSONContent[]) =>
  Array.some(content, (node) =>
    Array.some(node.content ?? [], (child) => child.type === "externalReference"),
  );

const placeBlocks = (tr: Transaction, fragment: Fragment): PlacedRange => {
  const { $from, empty } = tr.selection;
  const top = $from.depth > 0 ? $from.node(1) : undefined;

  if (empty && top?.isTextblock && top.content.size === 0) {
    const from = $from.before(1);

    tr.replaceWith(from, $from.after(1), fragment);
    return { from, to: from + fragment.size };
  }

  tr.deleteSelection();

  const { $from: $at } = tr.selection;
  const at = $at.depth > 0 ? $at.after(1) : $at.pos;

  tr.insert(at, fragment);
  return { from: at, to: at + fragment.size };
};

const landAfter = (tr: Transaction, to: number) => {
  if (!tr.doc.nodeAt(to)?.isTextblock) tr.insert(to, tr.doc.type.schema.nodes.paragraph.create());

  return tr.setSelection(TextSelection.create(tr.doc, to + 1));
};

const mapTracked = (tracked: TrackedClips, tr: Transaction) =>
  new Map(
    Array.filterMap(Array.fromIterable(tracked), ([token, clip]) => {
      const from = tr.mapping.map(clip.from, 1);
      const to = tr.mapping.map(clip.to, -1);

      return to > from ? Option.some([token, { ...clip, from, to }] as const) : Option.none();
    }),
  );

const pastedCallClipPlugin = () =>
  new Plugin<TrackedClips>({
    key: pastedCallClipKey,
    state: {
      init: () => new Map(),
      apply(tr, tracked) {
        const mapped = tr.docChanged ? mapTracked(tracked, tr) : tracked;
        const meta = tr.getMeta(pastedCallClipKey) as TrackedClipMeta | undefined;

        if (meta?.action === "track") {
          const original = tr.doc.slice(meta.from, meta.to).content;

          return new Map([...mapped, [meta.token, { from: meta.from, to: meta.to, original }]]);
        }
        if (meta?.action === "forget") {
          return new Map(Array.filter([...mapped], ([token]) => token !== meta.token));
        }

        return mapped;
      },
    },
  });

interface SettleClipOptions {
  readonly view: EditorView;
  readonly token: symbol;
  readonly content: Option.Option<readonly JSONContent[]>;
}

const settleClip = ({ view, token, content }: SettleClipOptions) => {
  const tracked = pastedCallClipKey.getState(view.state)?.get(token);

  if (tracked === undefined) return false;

  const tr = view.state.tr.setMeta(pastedCallClipKey, { action: "forget", token });
  const unchanged = view.state.doc.slice(tracked.from, tracked.to).content.eq(tracked.original);
  const fragment = Option.flatMap(
    Option.filter(content, () => unchanged),
    (rich) => fragmentOf(view.state.schema, rich),
  );

  if (Option.isSome(fragment)) {
    tr.replaceWith(tracked.from, tracked.to, fragment.value).setMeta("addToHistory", false);
  }

  view.dispatch(tr);
  return Option.isSome(fragment);
};

export const PasteCallClip = Extension.create<PasteCallClipOptions>({
  name: "pasteCallClip",
  priority: 1200,

  addProseMirrorPlugins() {
    const { editor } = this;
    const { adapter } = this.options;

    const upgrade = (clips: Array.NonEmptyReadonlyArray<CallClip>, token: symbol) => {
      const support = supportOf(editor.schema);
      const first = Array.headNonEmpty(clips);
      const url = first.source._tag === "share" ? first.source.url : callClipHref(first);
      const scope = adapter?.scopeKey("reintersect");

      void resolveCallUrl(adapter, url).then((resolved) => {
        if (editor.isDestroyed) return;

        const content = pipe(
          Option.fromNullable(resolved),
          Option.filter(() => scope === adapter?.scopeKey("reintersect")),
          Option.flatMap(({ identity }) =>
            Option.all(
              Array.map(clips, (clip) => callClipRichContent({ clip, identity, support })),
            ),
          ),
          Option.map(Array.flatten),
        );
        const upgraded = settleClip({ view: editor.view, token, content });

        if (upgraded && Option.exists(content, holdsChip)) {
          adapter?.onReferenceInserted?.({
            provider: "reintersect",
            source: "paste_recap",
            display: "chip",
            url,
          });
        }
      });
    };

    return [
      pastedCallClipPlugin(),
      new Plugin({
        props: {
          handlePaste(view, event) {
            const { schema } = view.state;
            const support = supportOf(schema);
            const pasted = clipboardDocument(event);

            if (support.quote && Option.exists(pasted, holdsQuoteRoot)) return false;

            const clips = Option.flatMap(pasted, clipsIn);
            const fallback = Option.flatMap(clips, (pastedClips) =>
              fragmentOf(
                schema,
                Array.flatMap(pastedClips, (clip) => callClipFallbackContent({ clip, support })),
              ),
            );

            if (Option.isNone(clips) || Option.isNone(fallback)) return false;

            const token = Symbol("pastedCallClip");
            const { tr } = view.state;
            const { from, to } = placeBlocks(tr, fallback.value);

            landAfter(tr, to)
              .setMeta(pastedCallClipKey, { action: "track", token, from, to })
              .setMeta("paste", true)
              .setMeta("uiEvent", "paste")
              .scrollIntoView();
            event.preventDefault();
            view.dispatch(tr);
            upgrade(clips.value, token);
            return true;
          },
        },
      }),
    ];
  },
});
