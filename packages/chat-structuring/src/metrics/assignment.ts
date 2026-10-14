import { Array } from "effect";

export const maximumWeightMatching = (weights: ReadonlyArray<ReadonlyArray<number>>) => {
  const widest = Array.reduce(weights, 0, (width, row) => Math.max(width, row.length));
  const size = Math.max(weights.length, widest);

  if (size === 0) return 0;

  const weightAt = (row: number, column: number) => weights[row - 1]?.[column - 1] ?? 0;
  const rowPotential = new Float64Array(size + 1);
  const columnPotential = new Float64Array(size + 1);
  const rowOfColumn = new Int32Array(size + 1);
  const way = new Int32Array(size + 1);
  const columns = Array.range(1, size);
  const columnsWithRoot = Array.range(0, size);

  for (const row of columns) {
    const minimum = new Float64Array(size + 1).fill(Number.POSITIVE_INFINITY);
    const used = new Uint8Array(size + 1);
    const start: readonly [number, number] = [Number.POSITIVE_INFINITY, 0];

    const search = (column: number): number => {
      const current = rowOfColumn[column];
      used[column] = 1;

      const [delta, next] = Array.reduce(columns, start, (best, candidate) => {
        if (used[candidate] === 1) return best;

        const reduced =
          -weightAt(current, candidate) - rowPotential[current] - columnPotential[candidate];
        if (reduced < minimum[candidate]) {
          minimum[candidate] = reduced;
          way[candidate] = column;
        }

        return minimum[candidate] < best[0] ? [minimum[candidate], candidate] : best;
      });

      for (const candidate of columnsWithRoot) {
        if (used[candidate] === 1) {
          rowPotential[rowOfColumn[candidate]] += delta;
          columnPotential[candidate] -= delta;
        } else {
          minimum[candidate] -= delta;
        }
      }

      return rowOfColumn[next] === 0 ? next : search(next);
    };

    const unwind = (column: number): void => {
      const previous = way[column];
      rowOfColumn[column] = rowOfColumn[previous];
      if (previous !== 0) unwind(previous);
    };

    rowOfColumn[0] = row;
    unwind(search(0));
  }

  return Array.reduce(columns, 0, (total, column) => total + weightAt(rowOfColumn[column], column));
};
