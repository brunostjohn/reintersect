export interface Located {
  readonly start: number;
  readonly end: number;
}

export const isLocated = (node: object): node is Located => "start" in node && "end" in node;

export const lineStartsOf = (source: string) => [
  0,
  ...Array.from(source.matchAll(/\n/g), (match) => match.index + 1),
];

export const locate = (lineStarts: ReadonlyArray<number>, offset: number) => {
  const search = (low: number, high: number): number => {
    if (low >= high) return low;

    const middle = Math.ceil((low + high) / 2);

    return lineStarts[middle] <= offset ? search(middle, high) : search(low, middle - 1);
  };

  const index = search(0, lineStarts.length - 1);

  return { line: index + 1, column: offset - lineStarts[index] + 1 };
};
