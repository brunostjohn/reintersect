import type { MemoryNewMessageSource } from "#source/types";

const WHITESPACE_RUN = /\s+/gu;
const MARKDOWN_EMPHASIS = /[*_~`]/gu;

export const normalizeQuote = (text: string) =>
  text
    .normalize("NFKC")
    .replace(MARKDOWN_EMPHASIS, "")
    .replace(WHITESPACE_RUN, " ")
    .trim()
    .toLocaleLowerCase();

export interface GroundQuoteOptions {
  readonly quote: string;
  readonly messageText: string;
}

export const groundQuote = ({ quote, messageText }: GroundQuoteOptions) => {
  const normalized = normalizeQuote(quote);

  return normalized.length > 0 && normalizeQuote(messageText).includes(normalized);
};

export type GroundedSourceOutcome =
  | { readonly outcome: "grounded"; readonly quote: string | null }
  | { readonly outcome: "quote_not_verbatim"; readonly quote: null }
  | { readonly outcome: "context_message" };

export interface GroundSourceOptions {
  readonly message: MemoryNewMessageSource;
  readonly quote: string | null;
}

export const groundSource = ({ message, quote }: GroundSourceOptions): GroundedSourceOutcome => {
  if (message.context) return { outcome: "context_message" };
  if (quote === null) return { outcome: "grounded", quote: null };

  return groundQuote({ quote, messageText: message.text })
    ? { outcome: "grounded", quote }
    : { outcome: "quote_not_verbatim", quote: null };
};
