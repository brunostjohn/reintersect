import type {
  CallSummaryItemGeneration,
  CallSummaryNextStepGeneration,
  CallSummaryTopicGeneration,
  CallSummaryWireGeneration,
} from "#schema/generation";
import type { CallSummaryIssue } from "./types";
import { Array, Either, Match, Option, pipe } from "effect";
import {
  CALL_SUMMARY_LIMITS,
  CALL_SUMMARY_REINTERSECT_OWNER,
  type CallPurpose,
  type CallSummary,
  isCalendarDate,
} from "#schema/summary";
import { CALL_SUMMARY_SCHEMA_VERSION } from "#versions";
import { cleanText, dedupeKey, type NormalisedItem, normaliseItem } from "./normalise";

const CITE = /^s(\d+)$/;

const FALLBACK_PURPOSES: readonly CallPurpose[] = ["decide"];

interface References {
  readonly segmentSeqs: ReadonlySet<number>;
  readonly handles: ReadonlySet<string>;
}

interface ValidateCallSummaryOptions extends References {
  readonly summary: CallSummaryWireGeneration;
  readonly external: boolean;
}

interface CiteIssuesOptions {
  readonly cites: readonly string[];
  readonly path: string;
  readonly segmentSeqs: ReadonlySet<number>;
}

interface HandleIssueOptions {
  readonly handle: string | null;
  readonly path: string;
  readonly handles: ReadonlySet<string>;
}

interface CheckedItem {
  readonly path: string;
  readonly original: CallSummaryItemGeneration;
  readonly normalised: NormalisedItem;
}

interface CheckedTopic {
  readonly path: string;
  readonly title: string;
  readonly purpose: CallSummaryTopicGeneration["purpose"];
  readonly entries: readonly CheckedItem[];
}

interface CheckedNextStep {
  readonly path: string;
  readonly original: CallSummaryNextStepGeneration;
  readonly text: string;
}

const resolvesCite = (cite: string, segmentSeqs: ReadonlySet<number>) =>
  pipe(
    Option.fromNullable(CITE.exec(cite)),
    Option.exists((match) => segmentSeqs.has(Number(match[1]))),
  );

const citeIssues = ({ cites, path, segmentSeqs }: CiteIssuesOptions): readonly CallSummaryIssue[] =>
  pipe(
    cites,
    Array.map((cite, index) => ({ cite, path: `${path}.cites[${index}]` })),
    Array.filter(({ cite }) => !resolvesCite(cite, segmentSeqs)),
    Array.map(({ cite, path: citePath }) => ({ kind: "unresolved_cite", path: citePath, cite })),
  );

const strayIssues = (text: string | null, path: string): readonly CallSummaryIssue[] =>
  text !== null && text.length === 0 ? [{ kind: "stray_cite_token", path }] : [];

const handleIssue = ({ handle, path, handles }: HandleIssueOptions): readonly CallSummaryIssue[] =>
  handle !== null && !handles.has(handle) ? [{ kind: "unknown_handle", path, handle }] : [];

const dueIssue = (due: string | null, path: string): readonly CallSummaryIssue[] =>
  due !== null && !isCalendarDate(due) ? [{ kind: "invalid_due", path, due }] : [];

const checkTopic = (topic: CallSummaryTopicGeneration, topicIndex: number): CheckedTopic => {
  const path = `topics[${topicIndex}]`;

  return {
    path,
    title: cleanText(topic.title),
    purpose: topic.purpose,
    entries: pipe(
      topic.items,
      Array.map((original, index) => ({
        path: `${path}.items[${index}]`,
        original,
        normalised: normaliseItem(original),
      })),
      Array.dedupeWith((left, right) => left.normalised.key === right.normalised.key),
    ),
  };
};

const itemIssues = ({ path, original, normalised }: CheckedItem, references: References) => [
  ...Array.flatMap(normalised.texts, ([field, text]) => strayIssues(text, `${path}.${field}`)),
  ...Array.flatMap(normalised.handles, ([field, handle]) =>
    handleIssue({ handle, path: `${path}.${field}`, handles: references.handles }),
  ),
  ...citeIssues({ cites: original.cites, path, segmentSeqs: references.segmentSeqs }),
];

const duplicateIssues = (topics: readonly CheckedTopic[]) =>
  Array.flatMap(topics, (topic, position): readonly CallSummaryIssue[] => {
    const earlier = new Set(
      Array.flatMap(Array.take(topics, position), ({ entries }) =>
        Array.map(entries, ({ normalised }) => normalised.key),
      ),
    );

    return pipe(
      topic.entries,
      Array.filter(({ normalised }) => normalised.key.length > 0 && earlier.has(normalised.key)),
      Array.map(({ path }) => ({ kind: "duplicate_item", path })),
    );
  });

const nextStepIssues = ({ path, original, text }: CheckedNextStep, references: References) => [
  ...strayIssues(text, `${path}.text`),
  ...handleIssue({
    handle: original.owner === CALL_SUMMARY_REINTERSECT_OWNER ? null : original.owner,
    path: `${path}.owner`,
    handles: references.handles,
  }),
  ...dueIssue(original.due, `${path}.due`),
  ...citeIssues({ cites: original.cites, path, segmentSeqs: references.segmentSeqs }),
];

export const validateCallSummary = ({
  summary,
  segmentSeqs,
  handles,
  external,
}: ValidateCallSummaryOptions): Either.Either<CallSummary, readonly CallSummaryIssue[]> => {
  const references = { segmentSeqs, handles };
  const headline = cleanText(summary.headline);
  const overview = {
    text: cleanText(summary.overview.text),
    cites: Array.dedupe(summary.overview.cites),
  };
  const topics = pipe(
    summary.topics,
    Array.map(checkTopic),
    Array.filter(({ entries }) => entries.length > 0),
  );
  const nextSteps = pipe(
    summary.nextSteps,
    Array.map((original, index) => ({
      path: `nextSteps[${index}]`,
      original,
      text: cleanText(original.text),
    })),
    Array.dedupeWith((left, right) => dedupeKey(left.text) === dedupeKey(right.text)),
  );

  const issues: readonly CallSummaryIssue[] = [
    ...strayIssues(headline, "headline"),
    ...strayIssues(overview.text, "overview.text"),
    ...(summary.overview.cites.length === 0 ? [{ kind: "overview_without_cites" as const }] : []),
    ...citeIssues({ cites: summary.overview.cites, path: "overview", segmentSeqs }),
    ...Array.flatMap(topics, (topic) => [
      ...strayIssues(topic.title, `${topic.path}.title`),
      ...Array.flatMap(topic.entries, (entry) => itemIssues(entry, references)),
    ]),
    ...duplicateIssues(topics),
    ...Array.flatMap(nextSteps, (step) => nextStepIssues(step, references)),
  ];

  const clean: CallSummary = {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline,
    overview,
    purposes: pipe(
      Array.dedupe(summary.purposes),
      Array.take(CALL_SUMMARY_LIMITS.purposes),
      Array.match({ onEmpty: () => FALLBACK_PURPOSES, onNonEmpty: (purposes) => purposes }),
    ),
    counterpart: pipe(
      Option.fromNullable(summary.counterpart),
      Option.filter(() => external),
      Option.map(({ name }) => cleanText(name)),
      Option.filter((name) => name.length > 0),
      Option.map((name) => ({ name })),
      Option.getOrNull,
    ),
    nextSteps: Array.map(nextSteps, ({ original, text }) => ({
      text,
      owner: original.owner,
      due: original.due,
      cites: Array.dedupe(original.cites),
    })),
    topics: Array.map(topics, ({ title, purpose, entries }) => ({
      title,
      purpose,
      items: Array.map(entries, ({ normalised }) => normalised.value),
    })),
  };

  return Array.match(issues, { onEmpty: () => Either.right(clean), onNonEmpty: Either.left });
};

const describeIssue = Match.type<CallSummaryIssue>().pipe(
  Match.discriminatorsExhaustive("kind")({
    unresolved_cite: ({ path, cite }) =>
      `${path}: "${cite}" is not a segment id from the transcript. Cite only [s<n>] ids shown in <transcript>.`,
    unknown_handle: ({ path, handle }) =>
      `${path}: "${handle}" is not a participant handle. Use a handle from <participants>, or null when it is unclear who it was.`,
    invalid_due: ({ path, due }) =>
      `${path}: "${due}" is not a real calendar date. Use YYYY-MM-DD for a date or day that was said, or null.`,
    stray_cite_token: ({ path }) =>
      `${path}: the text is empty once segment ids are removed. Write it in words and put ids only in "cites".`,
    duplicate_item: ({ path }) =>
      `${path}: repeats an item from an earlier topic. Keep it in one topic only.`,
    overview_without_cites: () => "overview.cites: the overview must cite at least one segment id.",
  }),
);

export const describeCallSummaryIssues = (issues: readonly CallSummaryIssue[]) =>
  Array.map(issues, (issue, index) => `${index + 1}. ${describeIssue(issue)}`).join("\n");
