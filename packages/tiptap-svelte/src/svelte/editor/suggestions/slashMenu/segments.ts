import type { SlashMenuItem, SlashMenuItemKind } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export type SlashMenuSegment = "commands" | "blocks" | "format";

export type SlashMenuFilter = "all" | SlashMenuSegment;

const SEGMENTS: ReadonlyArray<SlashMenuSegment> = ["commands", "blocks", "format"];

const ALL_FILTER: SlashMenuFilter = "all";

const SEGMENT_OF: Readonly<Record<SlashMenuItemKind, SlashMenuSegment | undefined>> = {
  format: "format",
  command: "commands",
  block: "blocks",
  reference: undefined,
};

export const SLASH_MENU_FILTER_LABELS: Readonly<Record<SlashMenuFilter, () => string>> = {
  all: m.common_labels_all,
  commands: m.editor_slash_filter_commands,
  blocks: m.editor_slash_filter_blocks,
  format: m.editor_slash_filter_format,
};

const segmentOf = ({ kind = "format" }: SlashMenuItem) => SEGMENT_OF[kind];

export const slashMenuSegments = (items: ReadonlyArray<SlashMenuItem>) =>
  Array.filter(SEGMENTS, (segment) => Array.some(items, (item) => segmentOf(item) === segment));

export const slashMenuFilters = (segments: ReadonlyArray<SlashMenuSegment>) =>
  segments.length > 1 ? Array.prepend(segments, ALL_FILTER) : [];

export const itemsInFilter = (items: ReadonlyArray<SlashMenuItem>, filter: SlashMenuFilter) =>
  filter === "all" ? items : Array.filter(items, (item) => segmentOf(item) === filter);

interface CycleFilterOptions {
  readonly filters: ReadonlyArray<SlashMenuFilter>;
  readonly current: SlashMenuFilter;
  readonly step: 1 | -1;
}

export const cycleFilter = ({ filters, current, step }: CycleFilterOptions) => {
  const index = Math.max(0, filters.indexOf(current));

  return filters[(index + step + filters.length) % filters.length] ?? "all";
};
