import type { TranscriptItemPreview } from "@reintersect/database/agentTranscript";
import type { TurnChainItem } from "./types";
import { Array, Order } from "effect";

export interface PersistedChainItemRow {
  id: string;
  partIndex: number;
  preview: unknown;
}

const byPartIndex = Order.mapInput(Order.number, ({ partIndex }: TurnChainItem) => partIndex);

export const persistedChainItems = (rows: readonly PersistedChainItemRow[]) =>
  Array.map(
    rows,
    ({ id, partIndex, preview }): TurnChainItem => ({
      key: id,
      partIndex,
      part: preview as TranscriptItemPreview,
      preview: preview as TranscriptItemPreview,
      local: false,
    }),
  );

export const mergeChainItems = (...lists: readonly (readonly TurnChainItem[])[]) =>
  Array.filter(
    Array.sort(
      new Map(Array.map(Array.flatten(lists), (item) => [item.partIndex, item] as const)).values(),
      byPartIndex,
    ),
    ({ preview }) => !("hidden" in preview),
  );
