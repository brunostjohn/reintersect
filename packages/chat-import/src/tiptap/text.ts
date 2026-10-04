import type { JSONContent, JSONMark } from "#types";
import { Array, Option, pipe } from "effect";

const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i;

const HTML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">" };

export const unescapeHtmlEntities = (text: string) =>
  text.replace(/&(amp|lt|gt);/g, (entity, name: string) => HTML_ENTITIES[name] ?? entity);

export const markOf = (type: "bold" | "italic" | "strike" | "code"): JSONMark => ({ type });

export const linkMark = (href: string) =>
  pipe(
    Option.some(href.trim()),
    Option.filter((value) => SAFE_LINK.test(value)),
    Option.map((value): JSONMark => ({ type: "link", attrs: { href: value } })),
  );

const normalizeMarks = (marks: ReadonlyArray<JSONMark>) => {
  const unique = Array.dedupeWith(marks, (left, right) => left.type === right.type);

  return Array.some(unique, (mark) => mark.type === "code") ? [markOf("code")] : unique;
};

export const textNodes = (text: string, marks: ReadonlyArray<JSONMark> = []) => {
  if (text.length === 0) return [];

  const normalized = normalizeMarks(marks);
  const node: JSONContent =
    normalized.length === 0 ? { type: "text", text } : { type: "text", text, marks: normalized };

  return [node];
};
