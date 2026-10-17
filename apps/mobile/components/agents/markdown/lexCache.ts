import type { TokensList } from "marked";
import { lexAgentMarkdown } from "./lexer";

export const LEX_CACHE_LIMIT = 200;

const lexed = new Map<string, TokensList>();

const evictOldest = () => {
  const oldest = lexed.keys().next();

  if (!oldest.done) lexed.delete(oldest.value);
};

export const lexSettledMarkdown = (content: string) => {
  const hit = lexed.get(content);

  if (hit !== undefined) {
    lexed.delete(content);
    lexed.set(content, hit);

    return hit;
  }

  const tokens = lexAgentMarkdown(content);

  lexed.set(content, tokens);
  if (lexed.size > LEX_CACHE_LIMIT) evictOldest();

  return tokens;
};
