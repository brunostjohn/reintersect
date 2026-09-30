import type { DOMOutputSpec } from "@tiptap/pm/model";
import { getTextBetween, getTextSerializersFromSchema, mergeAttributes } from "@tiptap/core";
import { Array, Either, Option, pipe } from "effect";
import { createNodeBase } from "#lib/node.ts";
import {
  decodeQuoteAttrs,
  isQuoteClipboardHtml,
  QUOTE_CLIPBOARD_SELECTOR,
  quoteAttrsFromHtml,
  quoteAttrsToHtml,
  quoteCaption,
  quoteSourceHash,
  quoteSourceLabel,
} from "./attrs";

const QUOTE_LINE_PREFIX = "> ";
const QUOTE_BODY_SELECTOR = "div.rei-quote-body";

const isHTMLElement = (node: Node): node is HTMLElement => node.nodeType === 1;

const quoteBodyElement = (node: Node) => {
  if (!isHTMLElement(node)) throw new Error("A quote parse rule matched a non-element node");

  return node.querySelector<HTMLElement>(QUOTE_BODY_SELECTOR) ?? node;
};

const prefixQuoteLines = (text: string) =>
  pipe(
    text.split("\n"),
    Array.map((line) => `${QUOTE_LINE_PREFIX}${line}`),
    Array.join("\n"),
  );

const lucideIcon = (className: string, ...shapes: DOMOutputSpec[]): DOMOutputSpec => [
  "svg",
  {
    class: className,
    xmlns: "http://www.w3.org/2000/svg",
    width: "14",
    height: "14",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  },
  ...shapes,
];

const QUOTE_META: DOMOutputSpec = [
  "div",
  { class: "rei-quote-meta" },
  lucideIcon(
    "rei-quote-icon",
    ["polyline", { points: "15 14 20 9 15 4" }],
    ["path", { d: "M4 20v-7a4 4 0 0 1 4-4h12" }],
  ),
  ["span", { class: "rei-quote-label" }, "Quoted"],
];

const QUOTE_CHEVRON = lucideIcon("rei-quote-chevron", ["path", { d: "m9 18 6-6-6-6" }]);

const quoteSource = (
  attributes: Record<string, string>,
  ...trailing: DOMOutputSpec[]
): DOMOutputSpec => [
  "a",
  { class: "rei-quote-source", ...attributes },
  ["span", { class: "rei-quote-avatar", "aria-hidden": "true" }],
  ["span", { class: "rei-quote-author" }],
  ...trailing,
];

export const Quote = createNodeBase({
  name: "quote",
  group: "block",
  content: "block+",
  isolating: true,
  defining: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      source: {
        default: null,
        rendered: false,
        parseHTML: (element) => quoteAttrsFromHtml(element).source,
      },
      anchor: {
        default: null,
        rendered: false,
        parseHTML: (element) => quoteAttrsFromHtml(element).anchor,
      },
    };
  },

  parseHTML() {
    return [
      { tag: "blockquote[data-quote]", priority: 60, contentElement: quoteBodyElement },
      {
        tag: QUOTE_CLIPBOARD_SELECTOR,
        priority: 60,
        getAttrs: (element) => (isQuoteClipboardHtml(element) ? null : false),
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const decoded = decodeQuoteAttrs(node.attrs);
    const quoteAttributes = Either.match(decoded, {
      onLeft: (): Record<string, string> => ({ "data-quote": "" }),
      onRight: quoteAttrsToHtml,
    });
    const source = Either.match(decoded, {
      onLeft: () => quoteSource({}),
      onRight: (attrs) =>
        Option.match(Option.fromNullable(quoteSourceHash(attrs.source)), {
          onNone: () => quoteSource({}),
          onSome: (href) =>
            quoteSource({ href, "aria-label": quoteSourceLabel(attrs.source) }, QUOTE_CHEVRON),
        }),
    });

    return [
      "blockquote",
      mergeAttributes(HTMLAttributes, quoteAttributes, { class: "notiptap rei-quote" }),
      ["div", { class: "rei-quote-rail", "aria-hidden": "true" }],
      [
        "div",
        { class: "rei-quote-column" },
        QUOTE_META,
        ["div", { class: "rei-quote-body" }, 0],
        source,
      ],
    ];
  },

  renderText({ node }) {
    const text = getTextBetween(
      node,
      { from: 0, to: node.content.size },
      { blockSeparator: "\n", textSerializers: getTextSerializersFromSchema(node.type.schema) },
    );

    return `${prefixQuoteLines(`${quoteCaption(node.attrs)}\n${text}`)}\n`;
  },

  renderMarkdown: (node, helpers) =>
    pipe(
      node.content ?? [],
      Array.map((child) => helpers.renderChildren([child])),
      Array.join("\n\n"),
      (body) => `${quoteCaption(node.attrs)}\n${body}`,
      prefixQuoteLines,
    ),
});
