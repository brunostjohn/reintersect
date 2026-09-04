import { Array } from "effect";

const DIGIT_BASE = 10;
const SETTLE_TURNS = 1;
const LANDING_TURNS = 1;

export const REEL_SPINS = 1;

export const REEL_CELL_COUNT = (SETTLE_TURNS + REEL_SPINS + LANDING_TURNS) * DIGIT_BASE;

export const REEL_CELLS = Array.makeBy(REEL_CELL_COUNT, (index) => index % DIGIT_BASE);

export const digitsOf = (value: number) => {
  const safe = Number.isFinite(value) ? Math.max(Math.trunc(value), 0) : 0;

  return [...String(safe)].map(Number);
};

export const reelColumns = (value: number) => {
  const digits = digitsOf(value);

  return digits.map((digit, index) => ({ digit, place: digits.length - 1 - index }));
};

export const changedColumns = (previous: ReadonlyArray<number>, next: ReadonlyArray<number>) => {
  const shift = next.length - previous.length;

  return next.flatMap((digit, index) => (previous[index - shift] === digit ? [] : [index]));
};

export const settledOffset = (offset: number) => offset % DIGIT_BASE;

export const boundaryDigit = (offset: number) => Math.ceil(offset) % DIGIT_BASE;

interface NextOffsetOptions {
  readonly current: number;
  readonly prev: number;
  readonly next: number;
  readonly spins: number;
}

export const nextOffset = ({ current, prev, next, spins }: NextOffsetOptions) => {
  const advance = spins * DIGIT_BASE + ((next - prev + DIGIT_BASE) % DIGIT_BASE);
  const earliest = Math.ceil(current) + advance;

  return earliest + ((((next - earliest) % DIGIT_BASE) + DIGIT_BASE) % DIGIT_BASE);
};

const MATRIX_TRANSLATE_Y = /^matrix\((?:\s*[^,]+,){5}\s*(-?[\d.]+)\s*\)$/u;

interface TranslatedCellsOptions {
  readonly transform: string;
  readonly cellPx: number;
}

export const translatedCells = ({ transform, cellPx }: TranslatedCellsOptions) => {
  if (cellPx <= 0) return undefined;

  const [, translated] = MATRIX_TRANSLATE_Y.exec(transform) ?? [];

  return translated === undefined ? undefined : -Number(translated) / cellPx;
};
