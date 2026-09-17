import type { ChainRenderItem } from "./chainGroups";
import type { PartByType } from "./types";
import { Array } from "effect";
import {
  getClosedReasoningHeading,
  getReasoningDetail,
  getReasoningHeading,
  splitReasoningSentences,
  startsWithReasoningHeading,
} from "./reasoningActivity";
import { ongoingLabel, settledLabel } from "./sentence";

export interface GroupedReasoningPart {
  part: PartByType<"reasoning">;
  partIndex: number;
}

export interface ReasoningGroupItem {
  kind: "reasoning";
  partIndex: number;
  parts: Array.NonEmptyReadonlyArray<GroupedReasoningPart>;
}

export type ChainRow = ChainRenderItem | ReasoningGroupItem;

const asHeadedReasoning = (item: ChainRenderItem): GroupedReasoningPart | undefined => {
  if (item.kind !== "part" || item.part.type !== "reasoning") return;

  const opening = item.part.state === "streaming" && item.part.text.trim().length === 0;

  if (!(opening || startsWithReasoningHeading(item.part.text))) return;

  return { part: item.part, partIndex: item.partIndex };
};

export const groupHeadedReasoning = (items: ReadonlyArray<ChainRenderItem>): ChainRow[] => {
  const rows: ChainRow[] = [];
  const pending: GroupedReasoningPart[] = [];

  const flush = () => {
    if (!Array.isNonEmptyArray(pending)) return;

    const [first] = pending;

    rows.push({ kind: "reasoning", partIndex: first.partIndex, parts: Array.copy(pending) });
    pending.length = 0;
  };

  for (const item of items) {
    const headed = asHeadedReasoning(item);

    if (headed) {
      pending.push(headed);
      continue;
    }

    flush();
    rows.push(item);
  }

  flush();
  return rows;
};

export const reasoningGroupTitle = (parts: Array.NonEmptyReadonlyArray<GroupedReasoningPart>) => {
  const closed = parts.findLast(({ part }) => getClosedReasoningHeading(part.text) !== undefined);

  if (closed === undefined) {
    return {
      text: ongoingLabel("Thinking"),
      changeKey: `${Array.lastNonEmpty(parts).partIndex}-pending`,
    };
  }

  const heading = getClosedReasoningHeading(closed.part.text) ?? "";
  const label = closed.part.state === "streaming" ? ongoingLabel : settledLabel;

  return { text: label(heading), changeKey: `${closed.partIndex}-heading` };
};

export const reasoningGroupLines = (parts: ReadonlyArray<GroupedReasoningPart>) =>
  parts.flatMap(({ part, partIndex }) => {
    const heading = getReasoningHeading(part.text);
    const opening = heading === undefined ? [] : [settledLabel(heading)];

    return [...opening, ...splitReasoningSentences(getReasoningDetail(part))].map(
      (text, index) => ({
        key: `${partIndex}-${index}`,
        text,
      }),
    );
  });
