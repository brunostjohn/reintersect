import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { QUOTE_NODE_TYPE, quoteContentBlocks, quoteNode } from "@reintersect/tiptap/isomorphic";
import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import { Array, Option, pipe } from "effect";

const isQuote = (node: ProseMirrorNode | null): node is ProseMirrorNode =>
  node?.type.name === QUOTE_NODE_TYPE;

const pastedQuotes = (slice: Slice) =>
  pipe(
    Option.liftPredicate(slice, ({ openStart, openEnd }) => openStart === 0 && openEnd === 0),
    Option.map(({ content }) => content.content),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.filter((nodes) => Array.every(nodes, isQuote)),
  );

const unwrapOpenStartQuote = (slice: Slice) => {
  const first = slice.content.firstChild;
  if (!(slice.openStart > 0 && isQuote(first))) return slice;

  const single = slice.content.childCount === 1;
  return new Slice(
    first.content.append(slice.content.cut(first.nodeSize)),
    slice.openStart - 1,
    single ? Math.max(slice.openEnd - 1, 0) : slice.openEnd,
  );
};

const unwrapOpenEndQuote = (slice: Slice) => {
  const last = slice.content.lastChild;
  if (!(slice.openEnd > 0 && isQuote(last))) return slice;

  const single = slice.content.childCount === 1;
  return new Slice(
    slice.content.cut(0, slice.content.size - last.nodeSize).append(last.content),
    single ? Math.max(slice.openStart - 1, 0) : slice.openStart,
    slice.openEnd - 1,
  );
};

const quoteBlocks = (quote: ProseMirrorNode) => quoteContentBlocks(quote.toJSON().content ?? []);

const insertsAsBlock = ({ selection }: EditorState) =>
  selection.empty &&
  selection.$from.depth === 1 &&
  selection.$from.parent.isTextblock &&
  selection.$from.parent.content.size === 0;

const dispatchPaste = (view: EditorView, tr: Transaction) => {
  view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
  return true;
};

const insertQuotes = (view: EditorView, quotes: ReadonlyArray<ProseMirrorNode>) => {
  const { schema, selection, tr } = view.state;
  const from = selection.$from.before(1);
  const nodes = Fragment.fromArray(
    Array.map(quotes, (quote) =>
      schema.nodeFromJSON(
        quoteNode({
          source: quote.attrs.source,
          anchor: quote.attrs.anchor,
          content: quoteBlocks(quote),
        }),
      ),
    ),
  );
  const after = from + nodes.size;

  tr.replaceWith(from, selection.$from.after(1), nodes);
  if (!tr.doc.nodeAt(after)?.isTextblock) {
    tr.insert(after, schema.nodes.paragraph.create());
  }
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  return dispatchPaste(view, tr);
};

const insertQuotesContent = (view: EditorView, quotes: ReadonlyArray<ProseMirrorNode>) =>
  dispatchPaste(
    view,
    view.state.tr.replaceSelection(
      Slice.maxOpen(
        Fragment.fromArray(Array.flatMap(quotes, (quote) => quote.content.content)),
        false,
      ),
    ),
  );

export const QuotePaste = Extension.create({
  name: "quotePaste",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformPasted: (slice) => unwrapOpenEndQuote(unwrapOpenStartQuote(slice)),

          handlePaste: (view, _event, slice) =>
            Option.match(pastedQuotes(slice), {
              onNone: () => false,
              onSome: (quotes) =>
                insertsAsBlock(view.state) &&
                Array.every(quotes, (quote) => Array.isNonEmptyArray(quoteBlocks(quote)))
                  ? insertQuotes(view, quotes)
                  : insertQuotesContent(view, quotes),
            }),
        },
      }),
    ];
  },
});
