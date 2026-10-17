import type { ActivityItemRow } from "@reintersect/zero";
import { Array } from "effect";

const SEED_LIMIT = 24;

const state = { seeds: new Map<string, ActivityItemRow>() };

export const rememberActivityRow = (row: ActivityItemRow) => {
  const others = Array.filter([...state.seeds], ([id]) => id !== row.id);

  state.seeds = new Map([...Array.takeRight(others, SEED_LIMIT - 1), [row.id, row] as const]);
};

export const seededActivityRow = (id: string) => state.seeds.get(id);
