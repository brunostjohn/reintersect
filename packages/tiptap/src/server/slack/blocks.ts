import type { JSONContent } from "@tiptap/core";
import type {
  Rendered,
  SlackInlineElement,
  SlackRenderContext,
  SlackRichTextElement,
  SlackRichTextList,
  SlackRichTextSection,
} from "./types.ts";
import { Array, Match } from "effect";
import { quoteCaption } from "#isomorphic/index.ts";
import {
  collapsedInline,
  combine,
  humaniseNodeName,
  inlineElements,
  rendered,
  textElement,
  withBold,
} from "./inline.ts";
import { richSection } from "./kit.ts";

const MAX_LIST_INDENT = 2;

interface ListItemEntry {
  readonly style: SlackRichTextList["style"];
  readonly indent: number;
  readonly ordinal: number;
  readonly section: SlackRichTextSection;
}

export const collapsedElements = (name: string) =>
  rendered<SlackRichTextElement>(
    [richSection([textElement(`· ${humaniseNodeName(name)}`)])],
    [name],
  );

const sectionOf = (inline: Rendered<SlackInlineElement>) =>
  rendered<SlackRichTextElement>(
    Array.isNonEmptyReadonlyArray(inline.items) ? [richSection(inline.items)] : [],
    inline.unsupported,
  );

const plainTextOf = (node: JSONContent): string =>
  node.type === "text"
    ? (node.text ?? "")
    : Array.join(Array.map(node.content ?? [], plainTextOf), "");

const TEXTBLOCK_TYPES: ReadonlyArray<string> = ["paragraph", "heading", "codeBlock"];

const nodeInline = (node: JSONContent, context: SlackRenderContext): Rendered<SlackInlineElement> =>
  Match.value(node.type ?? "unknown").pipe(
    Match.when(
      (type) => Array.contains(TEXTBLOCK_TYPES, type),
      () => inlineElements(node.content, context),
    ),
    Match.when(
      () => Array.isNonEmptyReadonlyArray(node.content ?? []),
      () => flattenInline(node.content, context),
    ),
    Match.orElse(collapsedInline),
  );

export const flattenInline = (
  nodes: ReadonlyArray<JSONContent> | undefined,
  context: SlackRenderContext,
): Rendered<SlackInlineElement> => {
  const bodies = Array.map(nodes ?? [], (node) => nodeInline(node, context));
  const filled = Array.filter(bodies, (body) => Array.isNonEmptyReadonlyArray(body.items));

  return rendered(
    Array.flatMap(filled, (body, index) =>
      index === 0 ? body.items : [textElement("\n"), ...body.items],
    ),
    Array.flatMap(bodies, (body) => body.unsupported),
  );
};

export const quoteElements = (inline: Rendered<SlackInlineElement>) =>
  rendered<SlackRichTextElement>(
    Array.isNonEmptyReadonlyArray(inline.items)
      ? [{ type: "rich_text_quote", elements: inline.items }]
      : [],
    inline.unsupported,
  );

export const captionedQuote = (node: JSONContent, context: SlackRenderContext) => {
  const body = flattenInline(node.content, context);

  return quoteElements(
    rendered([textElement(`${quoteCaption(node.attrs)}\n`), ...body.items], body.unsupported),
  );
};

const listEntries = (
  list: JSONContent,
  indent: number,
  context: SlackRenderContext,
): Rendered<ListItemEntry> => {
  const style: ListItemEntry["style"] = list.type === "orderedList" ? "ordered" : "bullet";
  const start = typeof list.attrs?.start === "number" ? list.attrs.start : 1;
  const level = Math.min(indent, MAX_LIST_INDENT);

  return combine(
    Array.map(list.content ?? [], (item, index) =>
      combine(
        Array.map(item.content ?? [], (child) =>
          Match.value(child.type ?? "unknown").pipe(
            Match.when(
              (type) => type === "bulletList" || type === "orderedList",
              () => listEntries(child, indent + 1, context),
            ),
            Match.orElse(() => {
              const inline = nodeInline(child, context);

              return rendered(
                Array.isNonEmptyReadonlyArray(inline.items)
                  ? [
                      {
                        style,
                        indent: level,
                        ordinal: start - 1 + index,
                        section: richSection(inline.items),
                      },
                    ]
                  : [],
                inline.unsupported,
              );
            }),
          ),
        ),
      ),
    ),
  );
};

const listElements = (list: JSONContent, context: SlackRenderContext) => {
  const entries = listEntries(list, 0, context);
  const groups = Array.match(entries.items, {
    onEmpty: () => [],
    onNonEmpty: (items) =>
      Array.groupWith(
        items,
        (left, right) => left.indent === right.indent && left.style === right.style,
      ),
  });

  return rendered<SlackRichTextElement>(
    Array.map(groups, (group) => {
      const [head] = group;
      const offset = head.style === "ordered" && head.ordinal > 0 ? { offset: head.ordinal } : {};

      return {
        type: "rich_text_list",
        style: head.style,
        indent: head.indent,
        ...offset,
        elements: Array.map(group, (entry) => entry.section),
      };
    }),
    entries.unsupported,
  );
};

export const textElements = (
  node: JSONContent,
  context: SlackRenderContext,
): Rendered<SlackRichTextElement> =>
  Match.value(node.type ?? "unknown").pipe(
    Match.when("paragraph", () => sectionOf(inlineElements(node.content, context))),
    Match.when("heading", () => {
      const inline = inlineElements(node.content, context);

      return sectionOf(rendered(Array.map(inline.items, withBold), inline.unsupported));
    }),
    Match.when("bulletList", () => listElements(node, context)),
    Match.when("orderedList", () => listElements(node, context)),
    Match.when("blockquote", () => quoteElements(flattenInline(node.content, context))),
    Match.when("quote", () => captionedQuote(node, context)),
    Match.when("codeBlock", () => {
      const code = plainTextOf(node);

      return rendered<SlackRichTextElement>(
        code.length > 0 ? [{ type: "rich_text_preformatted", elements: [textElement(code)] }] : [],
      );
    }),
    Match.orElse(collapsedElements),
  );
