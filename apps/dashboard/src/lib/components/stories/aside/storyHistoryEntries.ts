import type { JSONContent } from "@tiptap/core";
import type { StoryHistoryEntry, StoryHistoryPeriod, StoryHistoryPeriodLevel } from "./types";
import { type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { STORY_GATE_MARK, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Option, pipe, Schema } from "effect";

const LEAD_MONTH_FORMAT = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

const LEAD_MONTHS = Array.makeBy(12, (index) => LEAD_MONTH_FORMAT.format(Date.UTC(2000, index, 1)));

const DAY_LEAD = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}):\s*/;

const MONTH_LEAD = /^([A-Z][a-z]{2}) (\d{4}):\s*/;

const QUARTER_LEAD = /^Q([1-4]) (\d{4}):\s*/;

const YEARS_LEAD = /^(\d{4}) to (\d{4}):\s*/;

const YEAR_LEAD = /^(\d{4}):\s*/;

const HISTORY_REGION_KIND = "history";

const decodeGate = Schema.decodeUnknownOption(StoryGateSchema);

interface StoryHistoryLead {
  readonly period: StoryHistoryPeriod;
  readonly length: number;
}

interface PeriodParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly lastYear?: number;
}

interface GatedParagraph {
  readonly node: JSONContent;
  readonly gate: StoryGate | null;
}

const periodOf = (
  level: StoryHistoryPeriodLevel,
  { year, month, day, lastYear = year }: PeriodParts,
) => ({
  level,
  year,
  month,
  day,
  lastYear,
});

const monthNumber = (name: string) =>
  Option.map(
    Array.findFirstIndex(LEAD_MONTHS, (month) => month === name),
    (index) => index + 1,
  );

const isCalendarDay = ({ year, month, day }: PeriodParts) => {
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
};

const leadFrom = (
  match: RegExpExecArray | null,
  build: (groups: ReadonlyArray<string>) => Option.Option<StoryHistoryPeriod>,
) =>
  Option.flatMap(Option.fromNullable(match), (found) =>
    Option.map(
      build(Array.drop(found, 1)),
      (period): StoryHistoryLead => ({
        period,
        length: found[0].length,
      }),
    ),
  );

const LEAD_PARSERS: ReadonlyArray<(text: string) => Option.Option<StoryHistoryLead>> = [
  (text) =>
    leadFrom(DAY_LEAD.exec(text), ([month, day, year]) =>
      pipe(
        monthNumber(month),
        Option.map((number) => ({ year: Number(year), month: number, day: Number(day) })),
        Option.filter(isCalendarDay),
        Option.map((parts) => periodOf("day", parts)),
      ),
    ),
  (text) =>
    leadFrom(MONTH_LEAD.exec(text), ([month, year]) =>
      Option.map(monthNumber(month), (number) =>
        periodOf("month", { year: Number(year), month: number, day: 1 }),
      ),
    ),
  (text) =>
    leadFrom(QUARTER_LEAD.exec(text), ([quarter, year]) =>
      Option.some(
        periodOf("quarter", { year: Number(year), month: Number(quarter) * 3 - 2, day: 1 }),
      ),
    ),
  (text) =>
    leadFrom(YEARS_LEAD.exec(text), ([from, to]) =>
      Option.some(
        periodOf("years", { year: Number(from), month: 1, day: 1, lastYear: Number(to) }),
      ),
    ),
  (text) =>
    leadFrom(YEAR_LEAD.exec(text), ([year]) =>
      Option.some(periodOf("year", { year: Number(year), month: 1, day: 1 })),
    ),
];

export const storyHistoryLeadOf = (text: string) =>
  Array.findFirst(LEAD_PARSERS, (parse) => parse(text));

export const storyHistoryTail = <T>(nodes: ReadonlyArray<T>, isMarker: (node: T) => boolean) =>
  Option.match(Array.findFirstIndex(nodes, isMarker), {
    onNone: () => Array.empty<T>(),
    onSome: (index) => Array.drop(nodes, index + 1),
  });

const isHistoryMarker = (node: JSONContent) =>
  node.type === STORY_NODE.region && node.attrs?.kind === HISTORY_REGION_KIND;

export const storyHistoryBlocks = (doc: JSONContent | undefined) =>
  storyHistoryTail(doc?.content ?? [], isHistoryMarker);

export const isStoryHistoryMarkerNode = (type: string, kind: unknown) =>
  type === STORY_NODE.region && kind === HISTORY_REGION_KIND;

const paragraphsOf = (block: JSONContent): ReadonlyArray<GatedParagraph> => {
  if (block.type === "paragraph") return [{ node: block, gate: null }];
  if (block.type !== STORY_NODE.privateSection) return [];

  const gate = Option.getOrNull(decodeGate(block.attrs?.gate));

  return Array.filterMap(block.content ?? [], (child) =>
    Option.liftPredicate({ node: child, gate }, () => child.type === "paragraph"),
  );
};

const markGate = (node: JSONContent) =>
  pipe(
    Option.fromNullable(node.marks),
    Option.flatMap((marks) => Array.findFirst(marks, ({ type }) => type === STORY_GATE_MARK)),
    Option.flatMap((mark) => decodeGate(mark.attrs?.gate)),
  );

const withoutGateMarks = (node: JSONContent): JSONContent =>
  node.marks === undefined
    ? node
    : { ...node, marks: Array.filter(node.marks, ({ type }) => type !== STORY_GATE_MARK) };

const stripLead = (content: ReadonlyArray<JSONContent>) =>
  pipe(
    Array.head(content),
    Option.flatMap((first) =>
      Option.flatMap(Option.fromNullable(first.type === "text" ? first.text : undefined), (text) =>
        Option.map(storyHistoryLeadOf(text), (lead) => ({ lead, first, text })),
      ),
    ),
    Option.match({
      onNone: () => ({ period: null, body: content }),
      onSome: ({ lead, first, text }) => ({
        period: lead.period,
        body:
          text.length > lead.length
            ? [{ ...first, text: text.slice(lead.length) }, ...Array.drop(content, 1)]
            : Array.drop(content, 1),
      }),
    }),
  );

const plainText = (nodes: ReadonlyArray<JSONContent>) =>
  Array.map(nodes, ({ text }) => text ?? "").join("");

const entryOf = ({ node, gate }: GatedParagraph, index: number) => {
  const content = node.content ?? [];
  const { period, body } = stripLead(content);

  return Option.liftPredicate(
    {
      key: typeof node.attrs?.blockId === "string" ? node.attrs.blockId : `history-${index}`,
      period,
      gate: gate ?? Option.getOrNull(Array.findFirst(content, markGate)),
      paragraph: { ...node, content: Array.map(body, withoutGateMarks) },
    } satisfies StoryHistoryEntry,
    () => plainText(body).trim() !== "",
  );
};

export const storyHistoryEntries = (blocks: ReadonlyArray<JSONContent>) =>
  Array.filterMap(Array.flatMap(blocks, paragraphsOf), entryOf);
