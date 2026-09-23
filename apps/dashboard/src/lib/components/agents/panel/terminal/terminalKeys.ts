export type ArrowDirection = "up" | "down" | "right" | "left";

export const ESCAPE_SEQUENCE = "\x1b";
export const TAB_SEQUENCE = "\t";
export const INTERRUPT_SEQUENCE = "\x03";

const ARROW_FINALS: Readonly<Record<ArrowDirection, string>> = {
  up: "A",
  down: "B",
  right: "C",
  left: "D",
};

const CONTROL_SYMBOLS: ReadonlyMap<string, string> = new Map([
  [" ", "\x00"],
  ["@", "\x00"],
  ["[", "\x1b"],
  ["\\", "\x1c"],
  ["]", "\x1d"],
  ["^", "\x1e"],
  ["_", "\x1f"],
  ["?", "\x7f"],
]);

const LETTER_PATTERN = /^[a-z]$/iu;

export const arrowSequence = (direction: ArrowDirection, applicationCursorKeys: boolean) =>
  `\x1b${applicationCursorKeys ? "O" : "["}${ARROW_FINALS[direction]}`;

export const controlCharacterFor = (key: string) => {
  if (LETTER_PATTERN.test(key)) {
    return String.fromCharCode(key.toLowerCase().charCodeAt(0) - 96);
  }

  return CONTROL_SYMBOLS.get(key);
};

export const isTerminalToggleShortcut = (event: KeyboardEvent) =>
  event.ctrlKey && !event.metaKey && !event.altKey && event.code === "Backquote";
