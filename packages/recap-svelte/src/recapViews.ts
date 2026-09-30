import type {
  CallSummary,
  CallSummaryItem,
  CallSummaryItemRef,
  CallSummaryNextStepRef,
  CallSummarySpineSectionKind,
} from "@reintersect/calls";
import type { RecapSummaryKind, RecapSummaryView, RecapViewChip } from "./types";
import { callSummaryHandleSide } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Schema } from "effect";
import { RECAP_KIND_GLYPHS, RECAP_OFFER_GLYPH } from "./recapGlyphs";
import { recapSectionTitle } from "./recapSections";

export const RECAP_SUMMARY_KINDS = [
  "next-steps",
  "agreed",
  "to-confirm",
  "concerns",
  "blocked",
  "open-questions",
  "figures",
  "ideas",
  "what-worked",
  "problems",
  "changes",
  "updates",
  "quotes",
] as const satisfies readonly RecapSummaryKind[];

export const RECAP_VIEW_SECTIONS: Partial<Record<RecapSummaryKind, CallSummarySpineSectionKind>> = {
  "next-steps": "nextSteps",
  agreed: "agreed",
  "to-confirm": "claims",
  concerns: "concerns",
  blocked: "blocked",
  "open-questions": "openQuestions",
  figures: "offer",
  ideas: "ideas",
  quotes: "quotes",
};

export const RECAP_TAGGED_VIEWS: ReadonlySet<RecapSummaryKind> = new Set(["updates"]);

const LESSON_KINDS = {
  worked: "what-worked",
  problem: "problems",
  change: "changes",
} as const satisfies Record<string, RecapSummaryKind>;

const decodeView = Schema.decodeUnknownOption(Schema.Literal("all", ...RECAP_SUMMARY_KINDS));

export const parseRecapSummaryView = (value: string | null | undefined): RecapSummaryView =>
  Option.getOrElse(decodeView(value), () => "all" as const);

export const recapItemKind = (item: CallSummaryItem): RecapSummaryKind | null =>
  Match.valueTags(item, {
    point: () => null,
    agreement: () => "agreed" as const,
    question: ({ answer }) => (answer === null ? ("open-questions" as const) : null),
    figure: () => "figures" as const,
    claim: () => "to-confirm" as const,
    concern: () => "concerns" as const,
    idea: () => "ideas" as const,
    lesson: ({ tone }) => LESSON_KINDS[tone],
    update: ({ status }) => (status === "blocked" ? ("blocked" as const) : ("updates" as const)),
    quote: () => "quotes" as const,
  });

const itemRefs = (summary: CallSummary) =>
  Array.flatMap(summary.topics, (topic, topicIndex) =>
    Array.map(
      topic.items,
      (item, itemIndex): CallSummaryItemRef => ({
        topic,
        item,
        target: { _tag: "item", topic: topicIndex, item: itemIndex },
      }),
    ),
  );

export const recapViewItems = (summary: CallSummary, view: RecapSummaryKind) =>
  Array.filter(itemRefs(summary), ({ item }) => recapItemKind(item) === view);

export const recapViewSteps = (summary: CallSummary) =>
  Array.map(
    summary.nextSteps,
    (nextStep, index): CallSummaryNextStepRef => ({
      nextStep,
      target: { _tag: "nextStep", index },
    }),
  );

const offered = (summary: CallSummary) =>
  summary.counterpart !== null &&
  Array.some(
    itemRefs(summary),
    ({ item }) => item._tag === "figure" && callSummaryHandleSide(item.statedBy) === "them",
  );

export const recapViewLabel = (summary: CallSummary, view: RecapSummaryKind) =>
  Match.value(view).pipe(
    Match.when("next-steps", () => m.calls_recap_section_next_steps()),
    Match.when("agreed", () => m.calls_recap_section_agreed()),
    Match.when("to-confirm", () => m.calls_recap_section_claims()),
    Match.when("concerns", () => m.calls_recap_section_concerns()),
    Match.when("blocked", () => m.calls_recap_section_blocked()),
    Match.when("open-questions", () => m.calls_recap_section_open_questions()),
    Match.when("figures", () =>
      offered(summary) ? m.calls_recap_view_offer() : m.calls_recap_view_figures(),
    ),
    Match.when("ideas", () => m.calls_recap_section_ideas()),
    Match.when("what-worked", () => m.calls_recap_view_worked()),
    Match.when("problems", () => m.calls_recap_view_problems()),
    Match.when("changes", () => m.calls_recap_view_changes()),
    Match.when("updates", () => m.calls_recap_view_updates()),
    Match.when("quotes", () => m.calls_recap_section_quotes()),
    Match.exhaustive,
  );

export const recapViewTitle = (summary: CallSummary, view: RecapSummaryKind) =>
  view === "figures" && offered(summary)
    ? recapSectionTitle("offer", summary.counterpart)
    : recapViewLabel(summary, view);

export const recapViewGlyph = (summary: CallSummary, view: RecapSummaryKind) =>
  view === "figures" && offered(summary) ? RECAP_OFFER_GLYPH : RECAP_KIND_GLYPHS[view];

export const recapViewChips = (summary: CallSummary) => {
  const kinds = Array.filterMap(itemRefs(summary), ({ item }) =>
    Option.fromNullable(recapItemKind(item)),
  );

  return Array.filterMap(RECAP_SUMMARY_KINDS, (view) => {
    const count =
      view === "next-steps"
        ? summary.nextSteps.length
        : Array.filter(kinds, (kind) => kind === view).length;

    return count === 0
      ? Option.none()
      : Option.some<RecapViewChip>({
          view,
          label: recapViewLabel(summary, view),
          icon: recapViewGlyph(summary, view),
          count,
        });
  });
};
