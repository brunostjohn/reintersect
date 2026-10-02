import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ChainRenderItem } from "./chainGroups";
import type { ReasoningPart } from "./reasoningActivity";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import {
  getClosedReasoningHeading,
  getReasoningDetail,
  getReasoningFlags,
  getReasoningHeading,
  splitReasoningSentences,
} from "./reasoningActivity";
import { ongoingLabel, settledLabel } from "./sentence";

export interface GroupedReasoningPart {
  part: ReasoningPart;
  partIndex: number;
}

export interface ReasoningGroupItem {
  kind: "reasoning";
  partIndex: number;
  parts: Array.NonEmptyReadonlyArray<GroupedReasoningPart>;
}

export interface ReasoningRunItem {
  kind: "reasoningRun";
  partIndex: number;
  parts: Array.NonEmptyReadonlyArray<GroupedReasoningPart>;
}

export type ChainRow = ChainRenderItem | ReasoningGroupItem | ReasoningRunItem;

const asReasoning = (item: ChainRenderItem): GroupedReasoningPart | undefined => {
  if (item.kind !== "part" || item.part.type !== "reasoning") return;

  return { part: item.part, partIndex: item.partIndex };
};

const isOpeningRun = (run: Array.NonEmptyReadonlyArray<GroupedReasoningPart>) =>
  Array.lastNonEmpty(run).part.state === "streaming" &&
  run.every(({ part }) => getReasoningFlags(part).empty);

export const groupHeadedReasoning = (items: ReadonlyArray<ChainRenderItem>): ChainRow[] => {
  const rows: ChainRow[] = [];
  const headed: GroupedReasoningPart[] = [];
  const run: GroupedReasoningPart[] = [];

  const flushHeaded = () => {
    if (!Array.isNonEmptyArray(headed)) return;

    const [first] = headed;

    rows.push({ kind: "reasoning", partIndex: first.partIndex, parts: Array.copy(headed) });
    headed.length = 0;
  };

  const flushRun = () => {
    if (!Array.isNonEmptyArray(run)) return;

    const [first] = run;

    if (isOpeningRun(run)) {
      headed.push(...run);
    } else {
      flushHeaded();
      rows.push({ kind: "reasoningRun", partIndex: first.partIndex, parts: Array.copy(run) });
    }

    run.length = 0;
  };

  for (const item of items) {
    const reasoning = asReasoning(item);

    if (reasoning && !getReasoningFlags(reasoning.part).headed) {
      run.push(reasoning);
      continue;
    }

    flushRun();

    if (reasoning) {
      headed.push(reasoning);
      continue;
    }

    flushHeaded();
    rows.push(item);
  }

  flushRun();
  flushHeaded();
  return rows;
};

export const resolveReasoningPart = (part: ReasoningPart, detail: TranscriptPart | undefined) =>
  detail?.type === "reasoning" ? detail : part;

export const reasoningRunDetail = (parts: ReadonlyArray<ReasoningPart>) =>
  getReasoningDetail({
    text: parts
      .map(({ text }) => text)
      .filter((text) => text.trim().length > 0)
      .join("\n\n"),
  });

export const reasoningGroupExpandable = (parts: ReadonlyArray<GroupedReasoningPart>) =>
  parts.some(({ part }) => {
    const { headed, hasDetail } = getReasoningFlags(part);

    return headed || hasDetail;
  });

export const reasoningGroupTitle = (parts: Array.NonEmptyReadonlyArray<GroupedReasoningPart>) => {
  const closed = parts.findLast(({ part }) => getClosedReasoningHeading(part.text) !== undefined);

  if (closed === undefined) {
    return {
      text: ongoingLabel(m.common_status_thinking()),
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
