import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Order, pipe, Schema } from "effect";

const Handle = Schema.NullOr(Schema.String);

const Cites = Schema.Array(Schema.String);

const SummaryItem = Schema.Struct({
  _tag: Schema.Literal(
    "point",
    "agreement",
    "question",
    "figure",
    "claim",
    "concern",
    "idea",
    "lesson",
    "update",
    "quote",
  ),
  text: Schema.optional(Schema.String),
  label: Schema.optional(Schema.String),
  value: Schema.optional(Schema.String),
  cites: Cites,
  answer: Schema.optional(Schema.NullOr(Schema.Struct({ text: Schema.String, by: Handle }))),
  statedBy: Schema.optional(Handle),
  addressed: Schema.optional(Schema.Boolean),
  backed: Schema.optional(Schema.Boolean),
  tone: Schema.optional(Schema.String),
  status: Schema.optional(Schema.String),
  owner: Schema.optional(Handle),
});

const Purpose = Schema.Literal("decide", "explore", "review", "sync", "learn", "pitched", "assess");

export const CallSummarySchema = Schema.Struct({
  handles: Schema.optional(
    Schema.Record({ key: Schema.String, value: Schema.Array(Schema.String) }),
  ),
  headline: Schema.String,
  overview: Schema.Struct({ text: Schema.String, cites: Cites }),
  purposes: Schema.Array(Purpose),
  counterpart: Schema.NullOr(Schema.Struct({ name: Schema.String })),
  nextSteps: Schema.Array(
    Schema.Struct({
      text: Schema.String,
      owner: Handle,
      due: Schema.NullOr(Schema.String),
      cites: Cites,
    }),
  ),
  topics: Schema.Array(Schema.Struct({ title: Schema.String, items: Schema.Array(SummaryItem) })),
});

export type CallSummary = typeof CallSummarySchema.Type;

export type CallSummaryItem = typeof SummaryItem.Type;

type CallPurpose = typeof Purpose.Type;

export const decodeCallSummary = (value: unknown) =>
  Option.getOrNull(Schema.decodeUnknownOption(CallSummarySchema)(value));

export type SpineKind =
  | "nextSteps"
  | "agreed"
  | "openQuestions"
  | "ideas"
  | "lessons"
  | "blocked"
  | "quotes"
  | "concerns"
  | "offer"
  | "claims";

export interface SummaryLine {
  key: string;
  text: string;
  cites: readonly string[];
  owner?: string | null;
  due?: string | null;
}

export interface SpineSection {
  kind: SpineKind;
  lines: readonly SummaryLine[];
}

export const itemText = (item: CallSummaryItem) =>
  item._tag === "figure" ? `${item.label ?? ""}: ${item.value ?? ""}` : (item.text ?? "");

const handleSide = (handle: string | null | undefined) => {
  if (handle === null || handle === undefined) return 2;

  return handle.startsWith("g") ? 0 : 1;
};

interface ItemEntry {
  item: CallSummaryItem;
  key: string;
}

type ItemSpec = readonly [
  keep: (item: CallSummaryItem) => boolean,
  rank: (item: CallSummaryItem) => number,
];

const NO_RANK = () => 0;

const LESSON_RANK: Record<string, number> = { change: 0, problem: 1, worked: 2 };

const isTag = (tag: CallSummaryItem["_tag"]) => (item: CallSummaryItem) => item._tag === tag;

const ITEM_SPECS: Record<Exclude<SpineKind, "nextSteps">, ItemSpec> = {
  agreed: [isTag("agreement"), NO_RANK],
  openQuestions: [(item) => item._tag === "question" && !item.answer, NO_RANK],
  ideas: [isTag("idea"), (item) => (item.backed ? 0 : 1)],
  lessons: [isTag("lesson"), (item) => LESSON_RANK[item.tone ?? ""] ?? 3],
  blocked: [(item) => item._tag === "update" && item.status === "blocked", NO_RANK],
  quotes: [isTag("quote"), NO_RANK],
  concerns: [isTag("concern"), NO_RANK],
  offer: [(item) => item._tag === "figure" && handleSide(item.statedBy) === 0, NO_RANK],
  claims: [isTag("claim"), (item) => handleSide(item.statedBy)],
};

const UNADDRESSED_FIRST: ItemSpec = [isTag("concern"), (item) => (item.addressed ? 1 : 0)];

const itemEntries = (summary: CallSummary, [keep, rank]: ItemSpec) =>
  pipe(
    Array.flatMap(summary.topics, (topic, topicIndex) =>
      Array.filterMap(topic.items, (item, itemIndex) =>
        keep(item)
          ? Option.some<ItemEntry>({ item, key: `i:${topicIndex}:${itemIndex}` })
          : Option.none(),
      ),
    ),
    Array.sort(Order.mapInput(Order.number, (entry: ItemEntry) => rank(entry.item))),
    Array.map(({ item, key }): SummaryLine => ({ key, text: itemText(item), cites: item.cites })),
  );

const nextStepLines = (summary: CallSummary, theirsFirst: boolean) => {
  const lines = Array.map(
    summary.nextSteps,
    (step, index): SummaryLine => ({
      key: `n:${index}`,
      text: step.text,
      cites: step.cites,
      owner: step.owner,
      due: step.due,
    }),
  );

  return theirsFirst
    ? Array.sort(
        lines,
        Order.mapInput(Order.number, (line: SummaryLine) => handleSide(line.owner)),
      )
    : lines;
};

type SectionSpec = readonly [kind: SpineKind, theirsFirst: boolean];

const buildSection = (summary: CallSummary, [kind, theirsFirst]: SectionSpec): SpineSection => {
  if (kind === "nextSteps") return { kind, lines: nextStepLines(summary, theirsFirst) };
  if (kind === "concerns" && theirsFirst)
    return { kind, lines: itemEntries(summary, UNADDRESSED_FIRST) };

  return { kind, lines: itemEntries(summary, ITEM_SPECS[kind]) };
};

const PURPOSE_SECTIONS: Record<CallPurpose, readonly SectionSpec[]> = {
  decide: [
    ["agreed", false],
    ["nextSteps", false],
    ["openQuestions", false],
  ],
  explore: [
    ["ideas", false],
    ["nextSteps", false],
    ["openQuestions", false],
  ],
  review: [
    ["lessons", false],
    ["agreed", false],
    ["nextSteps", false],
  ],
  sync: [
    ["blocked", false],
    ["nextSteps", false],
    ["agreed", false],
  ],
  learn: [
    ["quotes", false],
    ["concerns", false],
    ["nextSteps", false],
  ],
  pitched: [
    ["nextSteps", true],
    ["concerns", true],
    ["openQuestions", false],
  ],
  assess: [
    ["offer", false],
    ["nextSteps", true],
    ["claims", false],
    ["concerns", false],
  ],
};

export const summarySpine = (summary: CallSummary) =>
  pipe(
    summary.purposes,
    Array.flatMap((purpose) => PURPOSE_SECTIONS[purpose]),
    Array.dedupeWith(([left], [right]) => left === right),
    Array.map((spec) => buildSection(summary, spec)),
    Array.filter((section) => section.lines.length > 0),
  );

export const sectionTitle = (kind: SpineKind, counterpart: CallSummary["counterpart"]) =>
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

const sectionCount = ({ kind, lines: { length: count } }: SpineSection) =>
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

const CARD_COUNT_SECTIONS = 3;

export const summaryCountsLabel = (summary: CallSummary) => {
  const counts = Array.map(Array.take(summarySpine(summary), CARD_COUNT_SECTIONS), sectionCount);

  if (counts.length > 0) return Array.join(counts, " · ");
  if (summary.topics.length === 0) return "";

  return m.calls_recap_count_topics({ count: summary.topics.length });
};

const SEGMENT_CITE = /^s(\d+)$/;

export const citeSeq = (cite: string) =>
  pipe(
    Option.fromNullable(SEGMENT_CITE.exec(cite)),
    Option.flatMap(([, seq]) => Option.fromNullable(seq)),
    Option.map(Number),
  );

export const firstCiteSeq = (cites: readonly string[]) =>
  Option.getOrUndefined(Array.findFirst(cites, citeSeq));

const CITED_SEGMENTS_MAX = 200;

export const summaryCitedSeqs = (summary: CallSummary) =>
  pipe(
    [
      ...summary.overview.cites,
      ...Array.flatMap(summary.topics, ({ items }) => Array.flatMap(items, ({ cites }) => cites)),
      ...Array.flatMap(summary.nextSteps, ({ cites }) => cites),
    ],
    Array.filterMap(citeSeq),
    Array.dedupe,
    Array.sort(Order.number),
    Array.take(CITED_SEGMENTS_MAX),
  );
