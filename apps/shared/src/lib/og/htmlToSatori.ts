import type { OgElement, OgNode, OgStyle } from "./types";
import { Array, Option, Record } from "effect";
import { parseDocument } from "htmlparser2";

type HtmlNode = ReturnType<typeof parseDocument>["children"][number];

type HtmlElement = Extract<HtmlNode, { readonly attribs: { readonly [name: string]: string } }>;

const PARSE_OPTIONS = {
  lowerCaseAttributeNames: false,
  lowerCaseTags: false,
  recognizeSelfClosing: true,
};

const DECLARATION_SEPARATOR = /;(?![^(]*\))/u;

const NUMERIC_VALUE = /^-?(?:\d+\.?\d*|\.\d+)$/u;

const OMITTED_ATTRIBUTES = new Set(["class", "style"]);

const cssPropertyName = (property: string) =>
  property
    .replace(/^-ms-/u, "ms-")
    .replace(/-([a-z])/gu, (_, letter: string) => letter.toUpperCase());

const cssValue = (value: string) => (NUMERIC_VALUE.test(value) ? Number(value) : value);

const parseInlineStyle = (style: string): OgStyle =>
  Record.fromEntries(
    Array.filterMap(style.split(DECLARATION_SEPARATOR), (declaration) => {
      const separator = declaration.indexOf(":");
      const property = declaration.slice(0, separator).trim();
      const value = declaration.slice(separator + 1).trim();

      if (separator < 0 || property === "" || property.startsWith("--")) return Option.none();

      return Option.some([cssPropertyName(property), cssValue(value)] as const);
    }),
  );

const styleProp = (style: string | undefined) =>
  style === undefined ? {} : { style: parseInlineStyle(style) };

const childrenProp = (children: readonly OgNode[]) => {
  if (children.length === 0) return {};
  if (children.length === 1) return { children: children[0] };

  return { children };
};

const toElement = (element: HtmlElement): OgElement => ({
  type: element.name,
  key: null,
  props: {
    ...Record.filter(element.attribs, (_, name) => !OMITTED_ATTRIBUTES.has(name)),
    ...styleProp(element.attribs.style),
    ...childrenProp(Array.filterMap(element.children, toNode)),
  },
});

const toNode = (node: HtmlNode): Option.Option<OgNode> => {
  if ("attribs" in node) return Option.some(toElement(node));
  if (node.type === "text" && "data" in node) {
    return Option.liftPredicate(node.data, (text) => text.trim() !== "");
  }

  return Option.none();
};

export const htmlToSatori = (html: string): OgElement => {
  const nodes = Array.filterMap(parseDocument(html, PARSE_OPTIONS).children, toNode);
  const [root] = nodes;

  if (nodes.length === 1 && root !== undefined && typeof root !== "string") return root;

  return { type: "div", key: null, props: { style: { display: "flex" }, ...childrenProp(nodes) } };
};
