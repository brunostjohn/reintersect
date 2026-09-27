export interface RollingDigit {
  place: number;
  digit: number;
}

export const rollingDigits = (value: number) => {
  const text = String(Math.abs(Math.trunc(value)));

  return Array.from(text, (character, index) => ({
    place: text.length - 1 - index,
    digit: Number(character),
  }));
};
