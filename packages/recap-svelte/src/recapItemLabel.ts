import type { CallSummaryItem, CallSummaryLesson, CallSummaryUpdate } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const RECAP_LESSON_LABELS = {
  worked: () => m.calls_recap_kind_worked(),
  problem: () => m.calls_recap_kind_problem(),
  change: () => m.calls_recap_kind_change(),
} satisfies Record<CallSummaryLesson["tone"], () => string>;

export const RECAP_UPDATE_LABELS = {
  done: () => m.calls_recap_kind_done(),
  doing: () => m.calls_recap_kind_in_progress(),
  blocked: () => m.calls_recap_kind_blocked(),
} satisfies Record<CallSummaryUpdate["status"], () => string>;

export const recapItemLabel = (item: CallSummaryItem) =>
  Match.valueTags(item, {
    point: () => null,
    agreement: () => m.calls_recap_kind_agreement(),
    question: ({ answer }) =>
      answer === null ? m.calls_recap_kind_open_question() : m.calls_recap_kind_answered_question(),
    figure: () => m.calls_recap_kind_figure(),
    claim: () => m.calls_recap_kind_claim(),
    concern: () => m.calls_recap_kind_concern(),
    idea: () => m.calls_recap_kind_idea(),
    lesson: ({ tone }) => RECAP_LESSON_LABELS[tone](),
    update: ({ status }) => RECAP_UPDATE_LABELS[status](),
    quote: () => m.calls_recap_kind_quote(),
  });
