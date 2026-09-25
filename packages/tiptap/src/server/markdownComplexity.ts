import { Array, Number, String } from "effect";

interface LexerLoad {
  readonly chunkSpecials: number;
  readonly chunkLength: number;
  readonly inlineWeight: number;
  readonly lines: number;
  readonly depth: number;
}

const LEXER_SPECIALS = /[^*_~[<`@]/g;
const NESTING_PREFIX = /^([ \t]*)((?:(?:>|[-*+](?=[ \t]|$)|\d{1,9}[.)](?=[ \t]|$))[ \t]*)*)/;
const NESTING_MARKER = /[>*+-]|\d{1,9}[.)]/g;
const INDENT_COLUMNS_PER_LEVEL = 4;
const MAX_NESTING_DEPTH = 16;
const MAX_INLINE_WEIGHT = 2_000_000;
const MAX_BLOCK_SCAN = 11_000_000;
const EMPTY_LEXER_LOAD: LexerLoad = {
  chunkSpecials: 0,
  chunkLength: 0,
  inlineWeight: 0,
  lines: 0,
  depth: 0,
};

const nestingDepth = (line: string) => {
  const [, indent = "", markers = ""] = NESTING_PREFIX.exec(line) ?? [];
  const columns = indent.replace(/\t/g, "    ").length;

  return (
    Math.floor(columns / INDENT_COLUMNS_PER_LEVEL) + (markers.match(NESTING_MARKER)?.length ?? 0)
  );
};

const chunkWeight = ({ chunkSpecials, chunkLength }: LexerLoad) =>
  chunkSpecials * chunkSpecials + (chunkSpecials * chunkLength) / 10;

const addLexerLine = (load: LexerLoad, line: string): LexerLoad => {
  if (String.isEmpty(line.trim())) {
    return {
      ...load,
      chunkSpecials: 0,
      chunkLength: 0,
      inlineWeight: load.inlineWeight + chunkWeight(load),
    };
  }

  return {
    chunkSpecials: load.chunkSpecials + line.replace(LEXER_SPECIALS, "").length + 1,
    chunkLength: load.chunkLength + line.length + 1,
    inlineWeight: load.inlineWeight,
    lines: load.lines + 1,
    depth: Number.max(load.depth, nestingDepth(line)),
  };
};

export const isMarkdownTooComplex = (markdown: string) => {
  const load = Array.reduce(String.split(markdown, "\n"), EMPTY_LEXER_LOAD, addLexerLine);

  const inlineShare = (load.inlineWeight + chunkWeight(load)) / MAX_INLINE_WEIGHT;
  const blockShare = (load.lines * markdown.length) / MAX_BLOCK_SCAN;

  return load.depth > MAX_NESTING_DEPTH || inlineShare + blockShare > 1;
};
