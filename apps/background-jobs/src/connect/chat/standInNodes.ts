import type { JSONContent } from "@tiptap/core";
import { parseLinkUrl } from "@reintersect/effect/links";
import { textNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Predicate, pipe, String } from "effect";

export type NodeRewrite = (node: JSONContent) => Option.Option<ReadonlyArray<JSONContent>>;

export const linkedText = (text: string, href: string, marks: JSONContent["marks"] = []) =>
  textNode(text, [...marks, { type: "link", attrs: { href } }]);

export const isNodeOf = (types: ReadonlyArray<string>) => (type: string) =>
  Array.contains(types, type);

export const stringAttr = (attrs: JSONContent["attrs"], name: string) =>
  pipe(
    Option.fromNullable(attrs?.[name]),
    Option.filter(Predicate.isString),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );

export const webUrlAttr = (attrs: JSONContent["attrs"], name: string) =>
  Option.filter(stringAttr(attrs, name), (url) => Option.isSome(parseLinkUrl(url)));

const rewriteNode =
  (rewrite: NodeRewrite) =>
  (node: JSONContent): ReadonlyArray<JSONContent> =>
    Option.getOrElse(rewrite(node), () => [
      Option.match(Option.fromNullable(node.content), {
        onNone: () => node,
        onSome: (content) => ({ ...node, content: Array.flatMap(content, rewriteNode(rewrite)) }),
      }),
    ]);

export const rewriteNodes = (document: JSONContent, rewrite: NodeRewrite) =>
  Option.getOrElse(Array.head(rewriteNode(rewrite)(document)), () => document);
