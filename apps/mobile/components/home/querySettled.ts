import { Array } from "effect";

interface QueryDetails {
  readonly type: string;
}

export const listSettled = (rows: ReadonlyArray<unknown> | undefined, details: QueryDetails) =>
  details.type !== "unknown" || (rows?.length ?? 0) > 0;

export const rowSettled = (row: unknown, details: QueryDetails) =>
  details.type !== "unknown" || row !== undefined;

export const queriesSettled = (details: ReadonlyArray<QueryDetails>) =>
  Array.every(details, ({ type }) => type !== "unknown");

export const settledKeyOf = (details: ReadonlyArray<QueryDetails>) =>
  Array.map(details, ({ type }) => (type === "complete" ? "1" : "0")).join("");
