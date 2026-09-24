const WHITESPACE_RUN = /\s+/gu;
const TYPOGRAPHIC_DASH = /[\u2013\u2014]/gu;

export const SINGLE_LINE_TEXT_LIMIT = 2000;

export const withoutTypographicDashes = (value: string) => value.replace(TYPOGRAPHIC_DASH, "-");

export const singleLineText = (
  value: string | null | undefined,
  limit: number = SINGLE_LINE_TEXT_LIMIT,
) => withoutTypographicDashes((value ?? "").replace(WHITESPACE_RUN, " ").trim()).slice(0, limit);
