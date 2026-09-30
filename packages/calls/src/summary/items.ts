import type { CallSummaryItem } from "#schema/summary";

export const callSummaryHandleSide = (handle: string | null) => {
  if (handle === null) return null;

  return handle.startsWith("g") ? "them" : "us";
};

export const callSummaryItemText = (item: CallSummaryItem) =>
  item._tag === "figure" ? `${item.label}: ${item.value}` : item.text;
