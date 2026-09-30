import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import {
  QUOTE_NODE_TYPE,
  QuoteCallSourceSchema,
  quoteContentBlocks,
} from "@reintersect/tiptap/isomorphic";
import { Extension, findChildren } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Array, Option, pipe, Schema } from "effect";

interface CallChatQuotesOptions {
  callId: () => string | undefined;
}

const decodeCallSource = Schema.decodeUnknownOption(QuoteCallSourceSchema);

const isForeignQuote = (node: ProseMirrorNode, callId: string | undefined) =>
  node.type.name === QUOTE_NODE_TYPE &&
  !Option.exists(decodeCallSource(node.attrs.source), ({ id }) => id === callId);

const plainBlocks = (quote: ProseMirrorNode) =>
  Array.map(quoteContentBlocks(quote.toJSON().content ?? []), (block) =>
    quote.type.schema.nodeFromJSON(block),
  );

const pastedForeignQuotes = (slice: Slice, callId: string | undefined) =>
  pipe(
    Option.liftPredicate(slice, ({ openStart, openEnd }) => openStart === 0 && openEnd === 0),
    Option.map(({ content }) => content.content),
    Option.filter(Array.isNonEmptyReadonlyArray),
    Option.filter((nodes) => Array.every(nodes, (node) => isForeignQuote(node, callId))),
  );

const plainSlice = (slice: Slice, callId: string | undefined) =>
  Option.match(pastedForeignQuotes(slice, callId), {
    onNone: () => slice,
    onSome: (quotes) =>
      Slice.maxOpen(Fragment.fromArray(Array.flatMap(quotes, plainBlocks)), false),
  });

const plainDocument = (state: EditorState, callId: string | undefined) => {
  const quotes = findChildren(state.doc, (node) => isForeignQuote(node, callId));

  if (Array.isEmptyReadonlyArray(quotes)) return null;

  return Array.reduce(Array.reverse(quotes), state.tr, (tr, { node, pos }) =>
    tr.replaceWith(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize), plainBlocks(node)),
  );
};

export const CallChatQuotes = Extension.create<CallChatQuotesOptions>({
  name: "callChatQuotes",

  addOptions: () => ({ callId: () => undefined }),

  addProseMirrorPlugins() {
    const { callId } = this.options;

    return [
      new Plugin({
        key: new PluginKey("callChatQuotes"),
        props: {
          transformPasted: (slice) => plainSlice(slice, callId()),
        },
        appendTransaction: (transactions, _previous, state) =>
          transactions.some((tr) => tr.docChanged) ? plainDocument(state, callId()) : null,
      }),
    ];
  },
});
