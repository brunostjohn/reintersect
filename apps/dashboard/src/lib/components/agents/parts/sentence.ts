const TERMINAL_PUNCTUATION = /[.!?…]+$/;

const THREE_OR_MORE_DOTS = /\.{3,}/g;

export const ELLIPSIS = "…";

export const normalizeEllipsis = (text: string) => text.replace(THREE_OR_MORE_DOTS, ELLIPSIS);

export const lowerFirst = (value: string) => `${value.slice(0, 1).toLowerCase()}${value.slice(1)}`;

export const pluralize = (count: number, noun: string, plural = `${noun}s`) =>
  `${count} ${count === 1 ? noun : plural}`;

export const settledLabel = (text: string) => {
  const trimmed = normalizeEllipsis(text.trim());

  return TERMINAL_PUNCTUATION.test(trimmed) ? trimmed : `${trimmed}.`;
};

export const ongoingLabel = (text: string) =>
  `${normalizeEllipsis(text.trim()).replace(TERMINAL_PUNCTUATION, "")}${ELLIPSIS}`;
