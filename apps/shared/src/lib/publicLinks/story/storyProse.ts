import type { JSONContent } from "@tiptap/core";
import type {
  PublicStoryFilesWire,
  PublicStoryProsePart,
  PublicStoryProseWire,
  PublicStoryQuoteAttrsWire,
} from "./types";
import { hasChatBody } from "@reintersect/connect-svelte/chat";
import {
  PUBLIC_STORY_QUOTE_NODE,
  PublicStoryQuoteAttrsSchema,
} from "@reintersect/effect/types/publicLink";
import { Array, Option, Record, Schema } from "effect";

type ProseItem =
  | { readonly _tag: "node"; readonly node: JSONContent }
  | {
      readonly _tag: "quote";
      readonly attrs: PublicStoryQuoteAttrsWire;
      readonly content: JSONContent;
    };

const MEDIA_NODES: ReadonlySet<string> = new Set(["image", "file", "video"]);

const KEPT_CELL_NODES: ReadonlySet<string> = new Set(["tableCell", "tableHeader"]);

const MediaIdSchema = Schema.Struct({ id: Schema.String });

const decodeMediaId = Schema.decodeUnknownOption(MediaIdSchema);

const decodeQuoteAttrs = Schema.decodeUnknownOption(PublicStoryQuoteAttrsSchema);

const fileShown = (node: JSONContent, files: PublicStoryFilesWire) =>
  Option.match(decodeMediaId(node.attrs), {
    onNone: () => true,
    onSome: ({ id }) => Record.has(files, id),
  });

const shownChildren = (node: JSONContent, files: PublicStoryFilesWire) =>
  Array.flatMap(node.content ?? [], (child) => shownNodes(child, files));

const quoteWords = (node: JSONContent, files: PublicStoryFilesWire) =>
  Option.liftPredicate([...shownChildren(node, files)], (words) =>
    hasChatBody({ type: "doc", content: words }),
  );

const hollowNode = (node: JSONContent) =>
  KEPT_CELL_NODES.has(node.type ?? "") ? [{ ...node, content: [{ type: "paragraph" }] }] : [];

const shownNodes = (node: JSONContent, files: PublicStoryFilesWire): ReadonlyArray<JSONContent> => {
  if (MEDIA_NODES.has(node.type ?? "")) return fileShown(node, files) ? [node] : [];
  if (node.type === PUBLIC_STORY_QUOTE_NODE) {
    return Option.match(quoteWords(node, files), {
      onNone: () => [],
      onSome: (words) => [{ type: "blockquote", content: words }],
    });
  }

  return Option.match(Option.fromNullable(node.content), {
    onNone: () => [node],
    onSome: (children) => {
      const shown = [...shownChildren(node, files)];
      const hollowed = Array.isNonEmptyReadonlyArray(children) && Array.isEmptyReadonlyArray(shown);

      return hollowed ? hollowNode(node) : [{ ...node, content: shown }];
    },
  });
};

const proseItems = (node: JSONContent, files: PublicStoryFilesWire) => {
  if (node.type !== PUBLIC_STORY_QUOTE_NODE) {
    return Array.filterMap(shownNodes(node, files), (shown) =>
      hasChatBody(shown) ? Option.some<ProseItem>({ _tag: "node", node: shown }) : Option.none(),
    );
  }

  const words = quoteWords(node, files);

  if (Option.isNone(words)) return [];

  return Option.match(decodeQuoteAttrs(node.attrs), {
    onNone: (): ReadonlyArray<ProseItem> => [
      { _tag: "node", node: { type: "blockquote", content: words.value } },
    ],
    onSome: (attrs): ReadonlyArray<ProseItem> => [
      { _tag: "quote", attrs, content: { type: "doc", content: words.value } },
    ],
  });
};

const documentOf = (items: ReadonlyArray<ProseItem>): JSONContent => ({
  type: "doc",
  content: Array.filterMap(items, (item) =>
    item._tag === "node" ? Option.some(item.node) : Option.none(),
  ),
});

export interface StoryProsePartsOptions {
  readonly block: PublicStoryProseWire;
  readonly files: PublicStoryFilesWire;
}

export const storyProseParts = ({ block, files }: StoryProsePartsOptions) => {
  const document: JSONContent = block.content;
  const items = Array.flatMap(document.content ?? [], (node) => proseItems(node, files));

  return Array.match(items, {
    onEmpty: () => Array.empty<PublicStoryProsePart>(),
    onNonEmpty: (shown) =>
      Array.map(
        Array.groupWith(shown, (self, that) => self._tag === "node" && that._tag === "node"),
        (group, index): PublicStoryProsePart => {
          const first = Array.headNonEmpty(group);
          const key = `${block.id}:${index}`;

          return first._tag === "quote"
            ? { _tag: "quote", key, attrs: first.attrs, content: first.content }
            : { _tag: "document", key, content: documentOf(group) };
        },
      ),
  });
};

export const proseEdgeTypes = (parts: Array.NonEmptyReadonlyArray<PublicStoryProsePart>) => {
  const edgeType = (part: PublicStoryProsePart, pick: "first" | "last") => {
    if (part._tag === "quote") return PUBLIC_STORY_QUOTE_NODE;

    const nodes = part.content.content ?? [];
    const node = pick === "first" ? Array.head(nodes) : Array.last(nodes);

    return Option.getOrElse(
      Option.flatMap(node, ({ type }) => Option.fromNullable(type)),
      () => "paragraph",
    );
  };

  return {
    first: edgeType(Array.headNonEmpty(parts), "first"),
    last: edgeType(Array.lastNonEmpty(parts), "last"),
  };
};
