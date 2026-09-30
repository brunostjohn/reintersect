import type {
  CallSummary,
  CallSummarySpineSection,
  CallSummarySpineSectionKind,
} from "@reintersect/calls";
import { callSummarySpine } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";

export const recapSectionTitle = (
  kind: CallSummarySpineSectionKind,
  counterpart: CallSummary["counterpart"],
) =>
  Match.value(kind).pipe(
    Match.when("nextSteps", () => m.calls_recap_section_next_steps()),
    Match.when("agreed", () => m.calls_recap_section_agreed()),
    Match.when("openQuestions", () => m.calls_recap_section_open_questions()),
    Match.when("ideas", () => m.calls_recap_section_ideas()),
    Match.when("lessons", () => m.calls_recap_section_lessons()),
    Match.when("blocked", () => m.calls_recap_section_blocked()),
    Match.when("quotes", () => m.calls_recap_section_quotes()),
    Match.when("concerns", () => m.calls_recap_section_concerns()),
    Match.when("offer", () =>
      counterpart === null
        ? m.calls_recap_section_offer()
        : m.calls_recap_section_offer_from({ name: counterpart.name }),
    ),
    Match.when("claims", () => m.calls_recap_section_claims()),
    Match.exhaustive,
  );

export const recapSectionCount = ({ kind, entries: { length: count } }: CallSummarySpineSection) =>
  Match.value(kind).pipe(
    Match.when("nextSteps", () => m.calls_recap_count_next_steps({ count })),
    Match.when("agreed", () => m.calls_recap_count_agreed({ count })),
    Match.when("openQuestions", () => m.calls_recap_count_open_questions({ count })),
    Match.when("ideas", () => m.calls_recap_count_ideas({ count })),
    Match.when("lessons", () => m.calls_recap_count_lessons({ count })),
    Match.when("blocked", () => m.calls_recap_count_blocked({ count })),
    Match.when("quotes", () => m.calls_recap_count_quotes({ count })),
    Match.when("concerns", () => m.calls_recap_count_concerns({ count })),
    Match.when("offer", () => m.calls_recap_count_offer({ count })),
    Match.when("claims", () => m.calls_recap_count_claims({ count })),
    Match.exhaustive,
  );

export const recapSummaryCounts = (summary: CallSummary, sections: number) =>
  pipe(
    Array.take(callSummarySpine(summary), sections),
    Array.map(recapSectionCount),
    Option.liftPredicate(Array.isNonEmptyReadonlyArray),
    Option.getOrElse(() =>
      summary.topics.length === 0
        ? []
        : [m.calls_recap_count_topics({ count: summary.topics.length })],
    ),
  );
