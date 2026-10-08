const NO_BREAK_SPACE = " ";
const LAST_WORD_GAP = /[ \t]+(\S+\s*)$/u;

export const keepLastWordsTogether = (text: string) =>
  text.replace(LAST_WORD_GAP, `${NO_BREAK_SPACE}$1`);
