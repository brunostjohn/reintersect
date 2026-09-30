import type { CallSummary, CallSummaryItem } from "@reintersect/calls";
import type { MemoryCall } from "#memory/callSelect";
import { callSummaryItemText } from "@reintersect/calls";
import { Array, HashSet, Option, pipe } from "effect";

const SUMMARY_CITE = /^s(\d+)$/u;

const topicItems = (summary: CallSummary) => Array.flatMap(summary.topics, ({ items }) => items);

const isOpenQuestion = (item: CallSummaryItem) => item._tag === "question" && item.answer === null;

const isAgreement = (item: CallSummaryItem) => item._tag === "agreement";

type SummarisedCall = Pick<MemoryCall, "summary" | "summaryTranscriptVersion">;

export const usableCallSummary = (call: SummarisedCall, transcriptVersion: number) =>
  pipe(
    Option.fromNullable(call.summary),
    Option.filter(() => call.summaryTranscriptVersion === transcriptVersion),
    Option.filter(
      (summary) =>
        summary.nextSteps.length > 0 ||
        Array.some(topicItems(summary), (item) => !isOpenQuestion(item)),
    ),
  );

export const callSummaryCitedSeqs = (summary: CallSummary) =>
  pipe(
    [
      ...summary.overview.cites,
      ...Array.flatMap(topicItems(summary), ({ cites }) => cites),
      ...Array.flatMap(summary.nextSteps, ({ cites }) => cites),
    ],
    Array.filterMap((cite) =>
      pipe(
        Option.fromNullable(SUMMARY_CITE.exec(cite)?.[1]),
        Option.map((seq) => Number(seq)),
      ),
    ),
    HashSet.fromIterable,
  );

export const callSummaryPriorText = (summary: CallSummary) => {
  const agreed = Array.filter(topicItems(summary), isAgreement);

  return [
    `Call summary: ${summary.headline}`,
    ...(Array.isNonEmptyReadonlyArray(agreed)
      ? [
          "Agreed on the call (not a Decision):",
          ...Array.map(agreed, (agreement) => `- ${callSummaryItemText(agreement)}`),
        ]
      : []),
    ...(Array.isNonEmptyReadonlyArray(summary.nextSteps)
      ? [
          "Next steps:",
          ...Array.map(
            summary.nextSteps,
            ({ due, text }) => `- ${text}${due === null ? "" : ` (due ${due})`}`,
          ),
        ]
      : []),
  ].join("\n");
};

export const callSummaryDedupTexts = (summary: CallSummary) => {
  const [notes, agreed] = Array.partition(topicItems(summary), isAgreement);

  return [
    ...Array.map(notes, callSummaryItemText),
    ...Array.map(summary.nextSteps, ({ text }) => text),
    ...Array.map(agreed, callSummaryItemText),
  ];
};
