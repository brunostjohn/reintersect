import type { StoryGate, StoryPhase } from "@reintersect/effect/schema";
import type { StoryEvidenceEntry, StoryEvidenceKind } from "#stories/write/types";
import { UNKNOWN_MEMBER_NAME } from "@reintersect/effect/utils";
import { Array, DateTime, Option, Order, pipe } from "effect";
import { speakerLabel } from "#stories/voice/speakers";

export interface StoryPromptLabels {
  readonly people: ReadonlyMap<string, string>;
  readonly gates: ReadonlyMap<StoryGate, string>;
}

export interface RenderEvidenceOptions {
  readonly evidence: ReadonlyMap<string, StoryEvidenceEntry>;
  readonly covered: (gate: StoryGate | null) => boolean;
  readonly labels: StoryPromptLabels;
}

export const STORY_PHASE_LABELS: Readonly<Record<StoryPhase, string>> = {
  discussing: "Discussing",
  waiting: "Waiting",
  doing: "Doing",
  done: "Done",
  quiet: "Quiet",
};

const KIND_LABELS: Readonly<Record<StoryEvidenceKind, string>> = {
  message: "message",
  statusChange: "status change",
  cardLine: "card",
  decision: "Decision",
  callSegment: "call",
  dmExcerpt: "DM",
  agentAnswer: "agent answer",
  codingSession: "coding session",
};

const EVIDENCE_DATE = { locale: "en-GB", day: "numeric", month: "short" } as const;

const ANCHOR_KEY = /^a\d+$/;

const NEW_HEADING = "New since the last update";

const CITED_HEADING = "Already cited in the story";

const byKeyNumber = Order.mapInput(Order.number, ({ key }: StoryEvidenceEntry) =>
  Number.parseInt(key.slice(1), 10),
);

export const personName = (labels: StoryPromptLabels, memberId: string) =>
  labels.people.get(memberId) ?? UNKNOWN_MEMBER_NAME;

export const gateLabel = (labels: StoryPromptLabels, gate: StoryGate) =>
  labels.gates.get(gate) ?? gate;

const QUOTABLE = "quotable";

const kindLabel = ({ kind, phase, run }: StoryEvidenceEntry) =>
  Array.join(
    [
      phase === null ? KIND_LABELS[kind] : `${KIND_LABELS[kind]} (${STORY_PHASE_LABELS[phase]})`,
      ...(run === undefined ? [] : [QUOTABLE]),
    ],
    ", ",
  );

const speakersLabel = ({ speakers }: StoryEvidenceEntry) =>
  Option.map(Option.liftPredicate(speakers ?? [], Array.isNonEmptyReadonlyArray), (spoke) =>
    Array.join(Array.map(spoke, speakerLabel), ", "),
  );

const authorLabel = (
  labels: StoryPromptLabels,
  { authorMemberId, authorName }: StoryEvidenceEntry,
) =>
  Option.orElse(
    Option.map(Option.fromNullable(authorMemberId), (memberId) => personName(labels, memberId)),
    () => Option.fromNullable(authorName),
  );

const entryLine = (labels: StoryPromptLabels, entry: StoryEvidenceEntry) =>
  Array.join(
    [
      entry.key,
      kindLabel(entry),
      ...Option.toArray(authorLabel(labels, entry)),
      ...Option.toArray(speakersLabel(entry)),
      DateTime.format(entry.at, EVIDENCE_DATE),
      ...Option.toArray(
        Option.map(
          Option.fromNullable(entry.gate),
          (gate) => `private to ${gateLabel(labels, gate)}`,
        ),
      ),
      `"${entry.excerpt.replace(/\s+/g, " ").trim()}"`,
    ],
    " · ",
  );

interface GroupOptions {
  readonly heading: string;
  readonly entries: ReadonlyArray<StoryEvidenceEntry>;
  readonly labels: StoryPromptLabels;
}

const group = ({ heading, entries, labels }: GroupOptions) =>
  Array.match(Array.sort(entries, byKeyNumber), {
    onEmpty: () => `${heading}: none.`,
    onNonEmpty: (sorted) =>
      Array.join([`${heading}:`, ...Array.map(sorted, (entry) => entryLine(labels, entry))], "\n"),
  });

export const renderEvidence = ({ evidence, covered, labels }: RenderEvidenceOptions) => {
  const [fresh, anchors] = pipe(
    Array.fromIterable(evidence.values()),
    Array.filter(({ gate }) => covered(gate)),
    Array.partition(({ key }) => ANCHOR_KEY.test(key)),
  );

  return Array.join(
    [
      group({ heading: NEW_HEADING, entries: fresh, labels }),
      "",
      group({ heading: CITED_HEADING, entries: anchors, labels }),
    ],
    "\n",
  );
};
