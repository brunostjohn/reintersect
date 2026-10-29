import type { StoryGate, StoryMomentKind, StoryPhase } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";

export type StoryHistoryPeriodLevel = "day" | "month" | "quarter" | "year" | "years";

export interface StoryHistoryPeriod {
  readonly level: StoryHistoryPeriodLevel;
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly lastYear: number;
}

export interface StoryHistoryEntry {
  readonly key: string;
  readonly period: StoryHistoryPeriod | null;
  readonly gate: StoryGate | null;
  readonly paragraph: JSONContent;
}

interface StoryHistoryItemBase {
  readonly key: string;
  readonly at: number;
  readonly order: number;
}

export interface StoryHistoryEntryItem extends StoryHistoryItemBase {
  readonly kind: "entry";
  readonly period: StoryHistoryPeriod | null;
  readonly gate: StoryGate | null;
  readonly paragraph: JSONContent;
}

export interface StoryHistoryMomentItem extends StoryHistoryItemBase {
  readonly kind: "moment";
  readonly moment: StoryMomentKind;
  readonly title: string | null;
  readonly gate: StoryGate | null;
}

export interface StoryHistoryPhaseItem extends StoryHistoryItemBase {
  readonly kind: "phase";
  readonly phase: StoryPhase;
  readonly memberId: string | null;
}

export type StoryHistoryItem =
  | StoryHistoryEntryItem
  | StoryHistoryMomentItem
  | StoryHistoryPhaseItem;

export interface StoryHistoryMonthRow {
  readonly type: "month";
  readonly key: string;
  readonly label: string;
}

export interface StoryHistoryItemRow {
  readonly type: "item";
  readonly key: string;
  readonly item: StoryHistoryItem;
  readonly label: string | null;
  readonly continues: boolean;
}

export type StoryHistoryRow = StoryHistoryMonthRow | StoryHistoryItemRow;
