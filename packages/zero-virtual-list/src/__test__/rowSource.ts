export interface Row {
  id: string;
  createdAt: number;
  kind: string;
}

export interface StartRow {
  id: string;
  createdAt: number;
}

interface SourceRequest {
  dir: "forward" | "backward";
  limit: number;
  start: StartRow | null;
}

export const BASE_MS = 1_000_000;
export const STEP_MS = 1000;

export const neighbourMark = (value: Row | null | undefined) => {
  if (value === undefined) return "edge";
  if (value === null) return "unknown";

  return "row";
};

export const rowAt = (index: number): Row => ({
  id: `r${index}`,
  createdAt: BASE_MS + index * STEP_MS,
  kind: index % 2 === 0 ? "even" : "odd",
});

export const sourceOf = (count: number) => {
  const rows = Array.from({ length: count }, (_, index) => rowAt(index));
  const page = ({ dir, limit, start }: SourceRequest): Row[] => {
    if (dir === "forward") {
      const found = start === null ? 0 : rows.findIndex((row) => row.createdAt > start.createdAt);
      const from = found === -1 ? rows.length : found;
      return rows.slice(from, from + limit);
    }

    const found = rows.findIndex((row) => start !== null && row.createdAt >= start.createdAt);
    const to = start === null || found === -1 ? rows.length : found;
    return rows.slice(Math.max(0, to - limit), to).reverse();
  };
  return { rows, page };
};

export type Source = ReturnType<typeof sourceOf>;
