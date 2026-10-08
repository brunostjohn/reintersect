import type { JSONContent } from "@tiptap/core";
import { Either } from "effect";
import { EnrichedHtmlParseError } from "#errors/enrichedHtml.ts";
import { splitTextByEmoji } from "#isomorphic/emoji.ts";
import {
  CANONICAL_MARK_ORDER,
  CODE_BLOCK_TAG,
  DEFAULT_CODE_BLOCK_LANGUAGE,
  LINK_DEFAULT_REL,
  LINK_DEFAULT_TARGET,
  MENTION_ATTR_CONTEXT_LABEL,
  MENTION_ATTR_EMOJI,
  MENTION_ATTR_ID,
  MENTION_ATTR_INDICATOR,
  MENTION_ATTR_ITEM_TYPE,
  MENTION_ATTR_TEXT,
  MENTION_NATIVE_REPARSED_ATTRS,
  MENTION_TAG,
} from "./constants";
import { mentionStoredText } from "./mentionText";
import { type EnrichedHtmlToken, type OpenTagToken, tokenizeEnrichedHtml } from "./tokenizer";

interface ParserState {
  readonly tokens: readonly EnrichedHtmlToken[];
  readonly cursor: { index: number };
}

type MarkJson = NonNullable<JSONContent["marks"]>[number];

const MARK_TAG_TO_TYPE: Record<string, string> = {
  b: "bold",
  code: "code",
  i: "italic",
  s: "strike",
  u: "underline",
};

const TRANSPARENT_TAGS = new Set(["html", "head", "body"]);
const HEADING_TAGS: Record<string, number> = { h1: 1, h2: 2, h3: 3 };

const fail = (reason: EnrichedHtmlParseError["reason"], context: string): never => {
  throw new EnrichedHtmlParseError({ context, reason });
};

const peek = (state: ParserState) => state.tokens[state.cursor.index];
const advance = (state: ParserState) => {
  const token = state.tokens[state.cursor.index];
  state.cursor.index += 1;
  return token;
};

const assertNoAttributes = (token: OpenTagToken) => {
  if (token.attributes.size) {
    return fail("invalidAttribute", `${token.name}[${[...token.attributes.keys()].join(",")}]`);
  }
};

const sortMarks = (marks: readonly MarkJson[]): MarkJson[] =>
  [...marks].sort(
    (a, b) =>
      CANONICAL_MARK_ORDER.indexOf(a.type as (typeof CANONICAL_MARK_ORDER)[number]) -
      CANONICAL_MARK_ORDER.indexOf(b.type as (typeof CANONICAL_MARK_ORDER)[number]),
  );

const parseMention = (state: ParserState, token: OpenTagToken): JSONContent => {
  const allowed = new Set<string>([
    MENTION_ATTR_TEXT,
    MENTION_ATTR_INDICATOR,
    MENTION_ATTR_ID,
    MENTION_ATTR_ITEM_TYPE,
    MENTION_ATTR_EMOJI,
    MENTION_ATTR_CONTEXT_LABEL,
  ]);

  const attributes = new Map(
    [...token.attributes].map(([name, value]) => [
      MENTION_NATIVE_REPARSED_ATTRS[name] ?? name,
      value,
    ]),
  );

  for (const name of attributes.keys()) {
    if (!allowed.has(name)) return fail("invalidAttribute", `${MENTION_TAG}[${name}]`);
  }

  while (!token.selfClosing) {
    const child = advance(state);
    if (!child) return fail("unbalancedTag", MENTION_TAG);
    if (child.kind === "close" && child.name === MENTION_TAG) break;
    if (child.kind !== "text") return fail("unexpectedTag", `inside ${MENTION_TAG}`);
  }

  const attribute = (name: string) => attributes.get(name) ?? null;
  const itemType = attribute(MENTION_ATTR_ITEM_TYPE);
  return {
    attrs: {
      contextLabel: attribute(MENTION_ATTR_CONTEXT_LABEL),
      emoji: attribute(MENTION_ATTR_EMOJI),
      id: attribute(MENTION_ATTR_ID),
      itemType,
      text: mentionStoredText(attribute(MENTION_ATTR_TEXT), itemType),
    },
    type: "mention",
  };
};

const reAtomizeEmoji = (nodes: readonly JSONContent[]): JSONContent[] =>
  nodes.flatMap((node) => {
    if (node.type !== "text" || node.marks?.some((mark) => mark.type === "code")) {
      return [node];
    }
    return splitTextByEmoji(node.text ?? "").map((segment): JSONContent => {
      if (segment.kind === "emoji") return { attrs: { name: segment.name }, type: "emoji" };
      return node.marks?.length
        ? { marks: node.marks, text: segment.text, type: "text" }
        : { text: segment.text, type: "text" };
    });
  });

const mergeAdjacentText = (nodes: readonly JSONContent[]): JSONContent[] =>
  nodes.reduce<JSONContent[]>((merged, node) => {
    const previous = merged.at(-1);
    if (
      previous?.type === "text" &&
      node.type === "text" &&
      JSON.stringify(previous.marks ?? []) === JSON.stringify(node.marks ?? [])
    ) {
      previous.text = `${previous.text ?? ""}${node.text ?? ""}`;
      return merged;
    }
    merged.push({ ...node });
    return merged;
  }, []);

const dedupeMarks = (marks: readonly MarkJson[]): MarkJson[] => {
  const seen = new Set<string>();
  return marks.filter((mark) => {
    if (seen.has(mark.type)) return false;
    seen.add(mark.type);
    return true;
  });
};

const parseInline = (
  state: ParserState,
  closeTag: string,
  marks: readonly MarkJson[],
): JSONContent[] => {
  const nodes: JSONContent[] = [];

  while (true) {
    const token = advance(state);
    if (!token) return fail("unbalancedTag", closeTag);

    if (token.kind === "text") {
      nodes.push(
        marks.length
          ? { marks: sortMarks(marks), text: token.text, type: "text" }
          : { text: token.text, type: "text" },
      );
      continue;
    }

    if (token.kind === "close") {
      if (token.name !== closeTag) return fail("unbalancedTag", token.name);
      return nodes;
    }

    if (token.name === "br") {
      nodes.push({ type: "hardBreak" });
      continue;
    }
    if (token.name === MENTION_TAG) {
      nodes.push(parseMention(state, token));
      continue;
    }
    if (token.name === "a") {
      const href = token.attributes.get("href");
      if (href === undefined) return fail("invalidAttribute", "a without href");
      if (token.attributes.size > 1) {
        return fail("invalidAttribute", `a[${[...token.attributes.keys()].join(",")}]`);
      }
      const linkMark: MarkJson = {
        attrs: { class: null, href, rel: LINK_DEFAULT_REL, target: LINK_DEFAULT_TARGET },
        type: "link",
      };
      nodes.push(...parseInline(state, "a", dedupeMarks([...marks, linkMark])));
      continue;
    }
    const markType = MARK_TAG_TO_TYPE[token.name];
    if (markType) {
      assertNoAttributes(token);
      nodes.push(...parseInline(state, token.name, dedupeMarks([...marks, { type: markType }])));
      continue;
    }
    if (token.name === "img") return fail("imageTag", "inline img");
    return fail("unknownTag", `${token.name} in inline position`);
  }
};

const finishInline = (nodes: readonly JSONContent[]): JSONContent[] =>
  mergeAdjacentText(reAtomizeEmoji(nodes));

const parseParagraphLike = (state: ParserState, closeTag: string): JSONContent => {
  const content = finishInline(parseInline(state, closeTag, []));
  return content.length ? { content, type: "paragraph" } : { type: "paragraph" };
};

const parseCodeBlock = (state: ParserState): JSONContent => {
  const lines: string[] = [];
  while (true) {
    const token = advance(state);
    if (!token) return fail("unbalancedTag", CODE_BLOCK_TAG);
    if (token.kind === "close" && token.name === CODE_BLOCK_TAG) break;
    if (token.kind === "text") return fail("unexpectedText", `inside ${CODE_BLOCK_TAG}`);
    if (token.kind === "close") return fail("unbalancedTag", token.name);
    if (token.name === "br") {
      lines.push("");
      continue;
    }
    if (token.name !== "p") return fail("unexpectedTag", `${token.name} inside ${CODE_BLOCK_TAG}`);
    assertNoAttributes(token);

    const parts: string[] = [];
    while (true) {
      const inner = advance(state);
      if (!inner) return fail("unbalancedTag", "p");
      if (inner.kind === "close" && inner.name === "p") break;
      if (inner.kind !== "text") return fail("unexpectedTag", `inside ${CODE_BLOCK_TAG} line`);
      parts.push(inner.text);
    }
    lines.push(parts.join(""));
  }

  const text = lines.join("\n");
  return {
    attrs: { language: DEFAULT_CODE_BLOCK_LANGUAGE },
    type: "codeBlock",
    ...(text.length ? { content: [{ text, type: "text" }] } : {}),
  };
};

const parseBlockquote = (state: ParserState): JSONContent => {
  const content: JSONContent[] = [];
  while (true) {
    const token = advance(state);
    if (!token) return fail("unbalancedTag", "blockquote");
    if (token.kind === "close" && token.name === "blockquote") break;
    if (token.kind === "text") {
      if (token.text.trim().length) return fail("unexpectedText", "inside blockquote");
      continue;
    }
    if (token.kind === "close") return fail("unbalancedTag", token.name);
    if (token.name === "br") {
      content.push({ type: "paragraph" });
      continue;
    }
    if (token.name !== "p") return fail("unexpectedTag", `${token.name} inside blockquote`);
    assertNoAttributes(token);
    content.push(parseParagraphLike(state, "p"));
  }
  return { content, type: "blockquote" };
};

const parseList = (state: ParserState, token: OpenTagToken): JSONContent => {
  if (token.name === "ul" && token.attributes.get("data-type") === "checkbox") {
    return fail("checkboxList", "ul[data-type=checkbox]");
  }
  assertNoAttributes(token);

  const items: JSONContent[] = [];
  while (true) {
    const child = advance(state);
    if (!child) return fail("unbalancedTag", token.name);
    if (child.kind === "close" && child.name === token.name) break;
    if (child.kind === "text") {
      if (child.text.trim().length) return fail("unexpectedText", `inside ${token.name}`);
      continue;
    }
    if (child.kind === "close") return fail("unbalancedTag", child.name);
    if (child.name !== "li") return fail("unexpectedTag", `${child.name} inside ${token.name}`);
    if (child.attributes.has("checked")) return fail("checkboxList", "li[checked]");
    assertNoAttributes(child);

    items.push({ content: [parseParagraphLike(state, "li")], type: "listItem" });
  }

  return { content: items, type: token.name === "ul" ? "bulletList" : "orderedList" };
};

const parseBlock = (state: ParserState, token: OpenTagToken): JSONContent => {
  if (token.name === "p") {
    assertNoAttributes(token);
    return parseParagraphLike(state, "p");
  }
  const headingLevel = HEADING_TAGS[token.name];
  if (headingLevel) {
    assertNoAttributes(token);
    const content = finishInline(parseInline(state, token.name, []));
    return {
      attrs: { level: headingLevel },
      type: "heading",
      ...(content.length ? { content } : {}),
    };
  }
  if (token.name === "blockquote") {
    assertNoAttributes(token);
    return parseBlockquote(state);
  }
  if (token.name === CODE_BLOCK_TAG) {
    assertNoAttributes(token);
    return parseCodeBlock(state);
  }
  if (token.name === "ul" || token.name === "ol") {
    return parseList(state, token);
  }
  if (token.name === "img") return fail("imageTag", "block img");
  if (/^h[4-6]$/.test(token.name)) return fail("unexpectedTag", token.name);
  if (token.name in MARK_TAG_TO_TYPE || token.name === "a" || token.name === MENTION_TAG) {
    return fail("unexpectedTag", `${token.name} in block position`);
  }
  return fail("unknownTag", token.name);
};

export const enrichedHtmlToContent = (
  html: string,
): Either.Either<JSONContent, EnrichedHtmlParseError> => {
  try {
    const state: ParserState = { cursor: { index: 0 }, tokens: tokenizeEnrichedHtml(html) };
    const blocks: JSONContent[] = [];

    while (true) {
      const token = peek(state);
      if (!token) break;
      advance(state);

      if (token.kind === "text") {
        if (token.text.trim().length) return fail("unexpectedText", token.text.slice(0, 80));
        continue;
      }
      if (TRANSPARENT_TAGS.has(token.name)) continue;
      if (token.kind === "close") return fail("unbalancedTag", token.name);
      if (token.name === "br") {
        blocks.push({ type: "paragraph" });
        continue;
      }
      blocks.push(parseBlock(state, token));
    }

    return Either.right({ content: blocks, type: "doc" });
  } catch (error) {
    if (error instanceof EnrichedHtmlParseError) return Either.left(error);
    throw error;
  }
};
