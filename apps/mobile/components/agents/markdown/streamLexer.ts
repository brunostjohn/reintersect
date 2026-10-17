import type { Token } from "marked";
import { isMathToken, isMdxToken, lexAgentMarkdown } from "./lexer";

interface Lexed {
  readonly content: string;
  readonly tokens: readonly Token[];
}

const NOTHING_LEXED: Lexed = { content: "", tokens: [] };

const LATE_BOUND_SYNTAX = /^[ \t]*<[A-Z]|\$\$|^ {0,3}\[[^\]\n]+\]:/m;

const selfContained = new WeakMap<Token, boolean>();

const isSelfContained = (token: Token) => {
  const known = selfContained.get(token);

  if (known !== undefined) return known;

  const verdict =
    isMdxToken(token) ||
    isMathToken(token) ||
    token.type === "code" ||
    !LATE_BOUND_SYNTAX.test(token.raw);

  selfContained.set(token, verdict);

  return verdict;
};

const reusableCount = (tokens: readonly Token[]) =>
  tokens.flatMap((token, index) => (token.type === "space" ? [] : [index])).at(-2) ?? 0;

const lexWhole = (content: string) => ({ content, tokens: lexAgentMarkdown(content) });

const lexAppended = (previous: Lexed, content: string) => {
  if (content === previous.content) return previous;
  if (!content.startsWith(previous.content)) return lexWhole(content);

  const { tokens } = previous;
  const kept = tokens.slice(0, reusableCount(tokens));
  const prefix = kept.map(({ raw }) => raw).join("");
  const settled = kept.every(
    (token, index) =>
      isSelfContained(token) &&
      !(token.type === "paragraph" && tokens[index + 1]?.type === "paragraph"),
  );

  if (!(settled && content.startsWith(prefix))) return lexWhole(content);

  const tail = lexAgentMarkdown(content.slice(prefix.length));

  if (Object.keys(tail.links).length > 0) return lexWhole(content);

  return { content, tokens: [...kept, ...tail] };
};

export const createStreamLexer = () => {
  const latest = { lexed: NOTHING_LEXED };

  return (content: string) => {
    latest.lexed = lexAppended(latest.lexed, content);

    return latest.lexed.tokens;
  };
};
