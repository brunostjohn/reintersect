import { EnrichedHtmlParseError } from "#errors/enrichedHtml.ts";
import { decodeEntities } from "./entities";

export interface OpenTagToken {
  readonly kind: "open";
  readonly name: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly selfClosing: boolean;
}

export interface CloseTagToken {
  readonly kind: "close";
  readonly name: string;
}

export interface TextToken {
  readonly kind: "text";
  readonly text: string;
}

export type EnrichedHtmlToken = OpenTagToken | CloseTagToken | TextToken;

const TAG_PATTERN = /<(\/)?([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[a-zA-Z][\w-]*(?:="[^"]*")?)*)\s*(\/)?>/g;
const ATTRIBUTE_PATTERN = /([a-zA-Z][\w-]*)(?:="([^"]*)")?/g;

const parseAttributes = (raw: string): Map<string, string> => {
  const attributes = new Map<string, string>();
  for (const match of raw.matchAll(ATTRIBUTE_PATTERN)) {
    attributes.set(match[1], decodeEntities(match[2] ?? ""));
  }
  return attributes;
};

export const tokenizeEnrichedHtml = (html: string): EnrichedHtmlToken[] => {
  const tokens: EnrichedHtmlToken[] = [];
  TAG_PATTERN.lastIndex = 0;

  const pushText = (raw: string) => {
    if (!raw.length) return;
    if (raw.includes("<")) {
      throw new EnrichedHtmlParseError({ context: raw.slice(0, 80), reason: "malformedTag" });
    }
    tokens.push({ kind: "text", text: decodeEntities(raw) });
  };

  const tail = [...html.matchAll(TAG_PATTERN)].reduce((consumedUpTo, match) => {
    const index = match.index ?? 0;
    pushText(html.slice(consumedUpTo, index));

    const [, closeSlash, rawName, rawAttributes, selfCloseSlash] = match;
    const name = rawName.toLowerCase();
    if (closeSlash) {
      if (rawAttributes.trim().length || selfCloseSlash) {
        throw new EnrichedHtmlParseError({ context: match[0], reason: "malformedTag" });
      }
      tokens.push({ kind: "close", name });
    } else {
      tokens.push({
        attributes: parseAttributes(rawAttributes),
        kind: "open",
        name,
        selfClosing: Boolean(selfCloseSlash),
      });
    }

    return index + match[0].length;
  }, 0);
  pushText(html.slice(tail));

  return tokens;
};
