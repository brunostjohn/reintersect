import { EnrichedHtmlParseError } from "#errors/enrichedHtml.ts";

export const escapeText = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const escapeAttribute = (value: string): string => escapeText(value).replace(/"/g, "&quot;");

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export const decodeEntities = (value: string): string =>
  value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      const codePoint = Number.parseInt(body.slice(2), 16);
      if (Number.isNaN(codePoint)) {
        throw new EnrichedHtmlParseError({ context: match, reason: "unknownEntity" });
      }
      return String.fromCodePoint(codePoint);
    }
    if (body.startsWith("#")) {
      const codePoint = Number.parseInt(body.slice(1), 10);
      if (Number.isNaN(codePoint)) {
        throw new EnrichedHtmlParseError({ context: match, reason: "unknownEntity" });
      }
      return String.fromCodePoint(codePoint);
    }

    const decoded = NAMED_ENTITIES[body];
    if (decoded === undefined) {
      throw new EnrichedHtmlParseError({ context: match, reason: "unknownEntity" });
    }
    return decoded;
  });
