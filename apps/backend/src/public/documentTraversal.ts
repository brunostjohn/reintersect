import type { ReintersectJsonObject, ReintersectJsonValue } from "@reintersect/api";
import type { DocumentNodeOccurrence, ResolvedMention } from "./types";
import { Array, HashMap, Option, pipe } from "effect";

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const collectDocumentNodes = (
  value: unknown,
  path: ReadonlyArray<string | number> = [],
): ReadonlyArray<DocumentNodeOccurrence> => {
  if (!isRecord(value)) return [];

  const children = Array.isArray(value.content) ? value.content : [];

  return pipe(
    children,
    Array.flatMap((child, index) => collectDocumentNodes(child, [...path, "content", index])),
    Array.prepend({ node: value, path }),
  );
};

const mentionKey = (attributes: Readonly<Record<string, unknown>>) => {
  const rawType = attributes.itemType;
  const type = rawType === "post" ? "conversation" : rawType;

  if (type === "circle" && typeof attributes.slug === "string") {
    return `circle:slug:${attributes.slug}`;
  }

  return typeof type === "string" && typeof attributes.id === "string"
    ? `${type}:id:${attributes.id}`
    : undefined;
};

export const rewriteNodeAttributes = (
  value: ReintersectJsonValue,
  attributesFor: (node: Readonly<Record<string, unknown>>) => Option.Option<ReintersectJsonObject>,
): ReintersectJsonValue => {
  if (Array.isArray(value)) {
    return pipe(
      value,
      Array.map((child) => rewriteNodeAttributes(child as ReintersectJsonValue, attributesFor)),
    );
  }
  if (!isRecord(value)) return value;

  const entries = pipe(
    Object.entries(value),
    Array.map(
      ([key, child]) =>
        [key, rewriteNodeAttributes(child as ReintersectJsonValue, attributesFor)] as const,
    ),
  );
  const rewritten = Object.fromEntries(entries);

  return Option.match(attributesFor(value), {
    onNone: () => rewritten,
    onSome: (attrs) => ({ ...rewritten, attrs }),
  });
};

export const enrichDocumentMentions = (
  value: ReintersectJsonValue,
  mentions: HashMap.HashMap<string, ResolvedMention>,
) =>
  rewriteNodeAttributes(value, (node) =>
    pipe(
      node.type === "mention" && isRecord(node.attrs) ? mentionKey(node.attrs) : undefined,
      Option.fromNullable,
      Option.flatMap((reference) => HashMap.get(mentions, reference)),
      Option.map((mention) => ({
        contextLabel: mention.contextLabel,
        emoji: mention.emoji,
        id: mention.id,
        itemType: mention.type === "conversation" ? "post" : mention.type,
        text: mention.text,
      })),
    ),
  );

export const documentText = (value: unknown): string => {
  if (!isRecord(value)) return "";

  const own = typeof value.text === "string" ? value.text : "";
  const children = Array.isArray(value.content) ? value.content : [];
  const nested = pipe(children, Array.map(documentText), Array.join(""));

  return `${own}${nested}`;
};
