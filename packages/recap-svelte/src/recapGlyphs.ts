import type {
  CallSummaryItem,
  CallSummaryLesson,
  CallSummarySpineSectionKind,
  CallSummaryUpdate,
} from "@reintersect/calls";
import type { RecapGlyph, RecapSummaryKind } from "./types";
import Activity from "@lucide/svelte/icons/activity";
import Calculator from "@lucide/svelte/icons/calculator";
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import CircleCheck from "@lucide/svelte/icons/circle-check";
import CircleHelp from "@lucide/svelte/icons/circle-help";
import CircleSlash from "@lucide/svelte/icons/circle-slash";
import Contrast from "@lucide/svelte/icons/contrast";
import GraduationCap from "@lucide/svelte/icons/graduation-cap";
import Handshake from "@lucide/svelte/icons/handshake";
import Lightbulb from "@lucide/svelte/icons/lightbulb";
import ListTodo from "@lucide/svelte/icons/list-todo";
import MessageSquareText from "@lucide/svelte/icons/message-square-text";
import Quote from "@lucide/svelte/icons/quote";
import ReceiptText from "@lucide/svelte/icons/receipt-text";
import RefreshCw from "@lucide/svelte/icons/refresh-cw";
import ThumbsDown from "@lucide/svelte/icons/thumbs-down";
import ThumbsUp from "@lucide/svelte/icons/thumbs-up";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export const RECAP_OFFER_GLYPH = ReceiptText;

export const RECAP_KIND_GLYPHS = {
  "next-steps": ListTodo,
  agreed: Handshake,
  "to-confirm": MessageSquareText,
  concerns: CircleAlert,
  blocked: CircleSlash,
  "open-questions": CircleHelp,
  figures: Calculator,
  ideas: Lightbulb,
  "what-worked": ThumbsUp,
  problems: ThumbsDown,
  changes: RefreshCw,
  updates: Activity,
  quotes: Quote,
} as const satisfies Record<RecapSummaryKind, RecapGlyph>;

export const RECAP_SECTION_GLYPHS = {
  nextSteps: RECAP_KIND_GLYPHS["next-steps"],
  agreed: RECAP_KIND_GLYPHS.agreed,
  openQuestions: RECAP_KIND_GLYPHS["open-questions"],
  ideas: RECAP_KIND_GLYPHS.ideas,
  lessons: GraduationCap,
  blocked: RECAP_KIND_GLYPHS.blocked,
  quotes: RECAP_KIND_GLYPHS.quotes,
  concerns: RECAP_KIND_GLYPHS.concerns,
  offer: RECAP_OFFER_GLYPH,
  claims: RECAP_KIND_GLYPHS["to-confirm"],
} as const satisfies Record<CallSummarySpineSectionKind, RecapGlyph>;

const LESSON_TAGS = {
  worked: { icon: RECAP_KIND_GLYPHS["what-worked"], label: () => m.calls_recap_kind_worked() },
  problem: { icon: RECAP_KIND_GLYPHS.problems, label: () => m.calls_recap_kind_problem() },
  change: { icon: RECAP_KIND_GLYPHS.changes, label: () => m.calls_recap_kind_change() },
} as const satisfies Record<CallSummaryLesson["tone"], unknown>;

const UPDATE_TAGS = {
  done: { icon: CircleCheck, label: () => m.calls_recap_kind_done() },
  doing: { icon: Contrast, label: () => m.calls_recap_kind_in_progress() },
  blocked: { icon: RECAP_KIND_GLYPHS.blocked, label: () => m.calls_recap_kind_blocked() },
} as const satisfies Record<CallSummaryUpdate["status"], unknown>;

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
    lesson: ({ tone }) => LESSON_TAGS[tone].label(),
    update: ({ status }) => UPDATE_TAGS[status].label(),
    quote: () => m.calls_recap_kind_quote(),
  });

const tag = (icon: RecapGlyph, label: string) => ({ icon, label });

export const recapItemTag = (item: CallSummaryItem) =>
  Match.valueTags(item, {
    point: () => null,
    agreement: () => tag(RECAP_KIND_GLYPHS.agreed, m.calls_recap_kind_agreement()),
    question: ({ answer }) =>
      answer === null
        ? tag(RECAP_KIND_GLYPHS["open-questions"], m.calls_recap_kind_open_question())
        : null,
    figure: () => null,
    claim: () => tag(RECAP_KIND_GLYPHS["to-confirm"], m.calls_recap_tag_to_confirm()),
    concern: () => tag(RECAP_KIND_GLYPHS.concerns, m.calls_recap_kind_concern()),
    idea: () => tag(RECAP_KIND_GLYPHS.ideas, m.calls_recap_kind_idea()),
    lesson: ({ tone }) => tag(LESSON_TAGS[tone].icon, LESSON_TAGS[tone].label()),
    update: ({ status }) => tag(UPDATE_TAGS[status].icon, UPDATE_TAGS[status].label()),
    quote: () => null,
  });

interface RecapItemStateOptions {
  readonly item: CallSummaryItem;
  readonly nameOf: (handle: string | null) => string | null;
}

export const recapItemState = ({ item, nameOf }: RecapItemStateOptions) =>
  Match.valueTags(item, {
    point: () => null,
    agreement: () => null,
    question: ({ answer }) => {
      const by = answer === null ? null : nameOf(answer.by);

      return by === null ? null : m.calls_recap_answered_by({ name: by });
    },
    figure: () => null,
    claim: () => null,
    concern: ({ addressed }) => (addressed ? m.calls_recap_concern_addressed() : null),
    idea: ({ backed }) => (backed ? m.calls_recap_idea_backed() : null),
    lesson: () => null,
    update: () => null,
    quote: ({ by }) => nameOf(by),
  });
