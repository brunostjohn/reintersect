const TERMINAL_PUNCTUATION = /[.!?…]+$/;

export const lowerFirst = (value: string) => `${value.slice(0, 1).toLowerCase()}${value.slice(1)}`;

export const settledLabel = (text: string) => {
  const trimmed = text.trim();

  return TERMINAL_PUNCTUATION.test(trimmed) ? trimmed : `${trimmed}.`;
};

export const ongoingLabel = (text: string) => `${text.trim().replace(TERMINAL_PUNCTUATION, "")}...`;
