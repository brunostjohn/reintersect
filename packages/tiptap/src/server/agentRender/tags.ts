import type { RenderContext, TagAttributes } from "./types.ts";
import { Array, Option, pipe, String } from "effect";

const ATOM_BODY_MAX_CHARS = 2000;

export const ELLIPSIS = "…";

export const BLOCK_SEPARATOR = "\n\n";

const CUT_BOUNDARIES = ["\n\n", "\n", " "] as const;

const escapeAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;");

export const escapeClosingTags = (text: string) => text.replaceAll("</", "<\\/");

export const userText = ({ inQuote }: RenderContext, text: string) =>
  inQuote ? escapeClosingTags(text) : text;

const attributeList = (attributes: TagAttributes) =>
  pipe(
    Object.entries(attributes),
    Array.filterMap(([name, value]) =>
      Option.map(Option.fromNullable(value), (present) => ` ${name}="${escapeAttribute(present)}"`),
    ),
    Array.join(""),
  );

export const selfClosingTag = (name: string, attributes: TagAttributes) =>
  `<${name}${attributeList(attributes)} />`;

export const openTag = (name: string, attributes: TagAttributes) =>
  `<${name}${attributeList(attributes)}>`;

export const closeTag = (name: string) => `</${name}>`;

interface BodyTagOptions {
  readonly name: string;
  readonly attributes: TagAttributes;
  readonly body: string;
}

export const bodyTag = ({ name, attributes, body }: BodyTagOptions) =>
  String.isEmpty(String.trim(body))
    ? selfClosingTag(name, attributes)
    : Array.join([openTag(name, attributes), body, closeTag(name)], "\n");

export const presentText = (value: string | null | undefined) =>
  pipe(
    Option.fromNullable(value),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrUndefined,
  );

export const firstPresent = (values: ReadonlyArray<string | null | undefined>) =>
  pipe(
    values,
    Array.findFirst((value) => Option.fromNullable(presentText(value))),
    Option.getOrUndefined,
  );

const outsideTag = (prefix: string) => {
  const open = prefix.lastIndexOf("<");

  return open > prefix.lastIndexOf(">") ? prefix.slice(0, open) : prefix;
};

const lastBoundary = (prefix: string) =>
  pipe(
    CUT_BOUNDARIES,
    Array.findFirst((boundary) =>
      Option.liftPredicate(prefix.lastIndexOf(boundary), (index) => index >= prefix.length / 2),
    ),
    Option.getOrElse(() => prefix.length),
  );

export const boundaryCut = (text: string, limit: number) => {
  if (text.length <= limit) return text;

  const prefix = outsideTag(text.slice(0, Math.max(0, limit)));

  return String.trimEnd(prefix.slice(0, lastBoundary(prefix)));
};

export const capBody = (text: string) => {
  const capped = boundaryCut(text, ATOM_BODY_MAX_CHARS - ELLIPSIS.length);

  return capped.length < text.length ? `${capped}${ELLIPSIS}` : text;
};
