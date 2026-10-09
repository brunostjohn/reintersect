import type { StreamdownToken } from "svelte-streamdown/parser";
import { AGENT_INLINE_TAG_NAMES } from "@reintersect/background-jobs/ai/markdown";
import { Array, Option, Predicate } from "effect";
import { lex } from "svelte-streamdown/parser";
import { AGENT_MARKDOWN_EXTENSIONS } from "./inlineTagExtension";

interface LexToken {
  readonly type: string;
  readonly raw?: string;
}

interface LocatedBlock {
  readonly block: string;
  readonly start: number;
}

type ParagraphToken = Extract<StreamdownToken, { type: "paragraph" }>;

type ProseToken = Extract<StreamdownToken, { type: "paragraph" | "text" }>;

const INLINE_TAG_NAMES: ReadonlySet<string> = new Set(AGENT_INLINE_TAG_NAMES);

const INLINE_TAG_BLOCK = new RegExp(
  `^<(?:${AGENT_INLINE_TAG_NAMES.join("|")})(?:\\s+\\w+=(?:"[^"]*"|\\{[^}]*\\}))*\\s*\\/>\\s*$`,
);

const SINGLE_LINE_GAP = /^[ \t]*(?:\n[ \t]*)?$/;

const BLOCK_PARENTS: ReadonlySet<string> = new Set(["list", "list_item", "mdx", "align"]);

const QUOTE_PARENTS: ReadonlySet<string> = new Set(["blockquote", "alert"]);

const isLexToken = (value: unknown): value is LexToken =>
  Predicate.isRecord(value) &&
  typeof value.type === "string" &&
  (value.raw === undefined || typeof value.raw === "string");

const isInlineTag = (token: LexToken) =>
  token.type === "mdx" &&
  "tagName" in token &&
  typeof token.tagName === "string" &&
  INLINE_TAG_NAMES.has(token.tagName) &&
  "selfClosing" in token &&
  token.selfClosing === true;

const isProse = (token: LexToken): token is ProseToken =>
  (token.type === "paragraph" || token.type === "text") &&
  "text" in token &&
  typeof token.text === "string" &&
  "tokens" in token &&
  Array.isArray(token.tokens);

const rawText = ({ raw }: LexToken) => raw ?? "";

const gapAfter = (token: LexToken) => rawText(token).slice(rawText(token).trimEnd().length);

const softBreak = (gap: string) =>
  gap === "" ? [] : [{ type: "text", raw: gap, text: gap, escaped: false }];

const rawOf = (tokens: ReadonlyArray<LexToken>) => tokens.map(rawText).join("");

const tagInlines = (tags: Array.NonEmptyReadonlyArray<LexToken>) =>
  Array.flatMap(Array.zip(tags, ["", ...Array.map(tags, gapAfter)]), ([tag, gap]) => [
    ...softBreak(gap),
    { ...tag, raw: rawText(tag).trimEnd() },
  ]);

const tagParagraph = (tags: Array.NonEmptyReadonlyArray<LexToken>) =>
  ({
    type: "paragraph",
    raw: rawOf(tags),
    text: rawOf(tags).trimEnd(),
    tokens: tagInlines(tags),
  }) satisfies ParagraphToken;

const joinProse = <T extends LexToken>(
  tags: Array.NonEmptyReadonlyArray<LexToken>,
  prose: T & ProseToken,
) => ({
  ...prose,
  raw: rawOf(tags) + prose.raw,
  text: rawOf(tags) + prose.text,
  tokens: [
    ...tagInlines(tags),
    ...softBreak(gapAfter(Array.lastNonEmpty(tags))),
    ...(prose.tokens ?? []),
  ],
});

const childrenOf = (token: LexToken) => {
  if (!("tokens" in token && Array.isArray(token.tokens))) return undefined;

  const children = Array.filter(token.tokens, isLexToken);
  const quote = "text" in token && typeof token.text === "string" ? token.text : undefined;

  return QUOTE_PARENTS.has(token.type) && quote !== undefined && Array.some(children, isInlineTag)
    ? lex(quote, AGENT_MARKDOWN_EXTENSIONS)
    : children;
};

const foldChildren = <T extends LexToken>(token: T): T => {
  const children =
    BLOCK_PARENTS.has(token.type) || QUOTE_PARENTS.has(token.type) ? childrenOf(token) : undefined;

  return children === undefined ? token : { ...token, tokens: foldInlineTags(children) };
};

const foldRun = <T extends LexToken>(rest: Array.NonEmptyReadonlyArray<T>) => {
  const tags = Array.takeWhile(rest, isInlineTag);
  const after = Array.drop(rest, tags.length);
  const [next] = after;

  if (!Array.isNonEmptyReadonlyArray(tags)) {
    return [foldChildren(Array.headNonEmpty(rest)), Array.drop(rest, 1)] as const;
  }

  if (next !== undefined && isProse(next)) {
    return [joinProse(tags, next), Array.drop(after, 1)] as const;
  }

  return [tagParagraph(tags), after] as const;
};

type FoldedToken<T extends LexToken> = ReturnType<typeof foldRun<T>>[0];

export const foldInlineTags = <T extends LexToken>(tokens: ReadonlyArray<T>) =>
  Array.chop<T, FoldedToken<T>>(tokens, foldRun);

const isTagBlock = ({ block, start }: LocatedBlock) => start >= 0 && INLINE_TAG_BLOCK.test(block);

const locateBlocks = (content: string, blocks: ReadonlyArray<string>) => {
  const [, located] = Array.mapAccum(blocks, 0, (cursor, block) => {
    const start = content.indexOf(block, cursor);

    return [start === -1 ? cursor : start + block.length, { block, start }] as const;
  });

  return located;
};

export const joinInlineTagBlocks = (content: string, blocks: ReadonlyArray<string>) => {
  if (!blocks.some((block) => INLINE_TAG_BLOCK.test(block))) return blocks;

  const continues = (current: LocatedBlock | undefined, next: LocatedBlock) =>
    current === undefined ||
    (isTagBlock(current) &&
      next.start >= 0 &&
      SINGLE_LINE_GAP.test(
        content.slice(current.start + current.block.trimEnd().length, next.start),
      ));

  return Array.chop(locateBlocks(content, blocks), (rest) => {
    const run = Array.takeWhile(rest, (next, index) => continues(rest[index - 1], next));
    const first = Array.headNonEmpty(rest);
    const last = Option.getOrElse(Array.last(run), () => first);
    const block =
      run.length > 1 ? content.slice(first.start, last.start + last.block.length) : first.block;

    return [block, Array.drop(rest, Math.max(run.length, 1))] as const;
  });
};
