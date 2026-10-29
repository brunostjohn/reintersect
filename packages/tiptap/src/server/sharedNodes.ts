import type { JSONContent } from "@tiptap/core";
import { REINTERSECT_REFERENCE_LABELS } from "@reintersect/effect/schema/connectorResources";
import { Array, Option, pipe, String } from "effect";
import { paragraphNode, textNode } from "#isomorphic/index.ts";

export const NEUTRAL_LABELS = {
  post: "a conversation",
  message: REINTERSECT_REFERENCE_LABELS.message,
  decision: "a decision",
  agent: "a chat",
  call: "a call",
  circle: "a circle",
  story: "a story",
  person: "a person",
} as const;

export type Marks = JSONContent["marks"];

export const nonEmptyLabel = (value: string | null) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

export const withoutProvenance = (marks: Marks) =>
  pipe(
    Option.fromNullable(marks),
    Option.map((present) => Array.filter(present, ({ type }) => type !== "provenance")),
    Option.getOrUndefined,
  );

export const keptNode = (node: JSONContent) =>
  Option.match(Option.fromNullable(node.marks), {
    onNone: () => node,
    onSome: (marks) => ({ ...node, marks: withoutProvenance(marks) }),
  });

export const labelText = (label: string, marks: Marks) => [
  textNode(label, withoutProvenance(marks)),
];

export interface LinkTextOptions {
  readonly label: string;
  readonly href: string;
  readonly marks: Marks;
}

export const linkText = ({ label, href, marks }: LinkTextOptions) => [
  textNode(label, [
    ...Array.filter(withoutProvenance(marks) ?? [], ({ type }) => type !== "link"),
    { type: "link", attrs: { href } },
  ]),
];

export const quoteBlock = (content: ReadonlyArray<JSONContent>) => ({
  type: "blockquote",
  content: Array.fromIterable(content),
});

export const noticeQuote = (notice: string) => quoteBlock([paragraphNode([textNode(notice)])]);
