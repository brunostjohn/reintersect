import type { CallSummary, CallSummaryItem } from "@reintersect/calls";
import type {
  CallParticipantDisplaySource,
  SummaryHandleParticipant,
} from "@reintersect/effect/calls";
import type { CallSummaryDocumentKind, CallsIndexDocument } from "@reintersect/effect/types";
import type { CallDocumentCall } from "./callTranscriptDocuments";
import { CallSummarySchema, callSummaryItemText } from "@reintersect/calls";
import { displayNameForParticipant, summaryHandlesByParticipant } from "@reintersect/effect/calls";
import { callSummaryDocumentId } from "@reintersect/effect/services";
import { Array, HashMap, Match, Option, pipe, Schema, String } from "effect";
import { safeMessageText } from "./agentMessageText";
import { callDocumentBase } from "./callTranscriptDocuments";

const CITE_PATTERN = /^s(\d+)$/u;

export type CallSummaryParticipant = SummaryHandleParticipant & CallParticipantDisplaySource;

export interface CallSummaryDocumentCall extends CallDocumentCall {
  readonly summary: unknown;
  readonly participants: ReadonlyArray<CallSummaryParticipant>;
}

interface SummaryEntry {
  readonly summaryKind: CallSummaryDocumentKind;
  readonly index: number;
  readonly text: string;
  readonly cites: ReadonlyArray<string>;
}

type Names = HashMap.HashMap<string, string>;

const citedSeq = (cites: ReadonlyArray<string>) =>
  pipe(
    Array.head(cites),
    Option.flatMapNullable((cite) => CITE_PATTERN.exec(cite)?.[1]),
    Option.map(Number),
  );

const participantNames = (call: CallSummaryDocumentCall, speakerIds: ReadonlySet<string>) => {
  const handles = summaryHandlesByParticipant({ participants: call.participants, speakerIds });

  return HashMap.fromIterable(
    Array.filterMap(call.participants, (participant) =>
      Option.map(
        Option.fromNullable(handles.get(participant.id)),
        (handle) => [handle, displayNameForParticipant(participant)] as const,
      ),
    ),
  );
};

const attributed = (names: Names, handle: string | null, text: string) =>
  Option.match(
    Option.flatMap(Option.fromNullable(handle), (known) => HashMap.get(names, known)),
    { onNone: () => text, onSome: (name) => `${name}: ${text}` },
  );

const itemText = (names: Names, item: CallSummaryItem) =>
  Match.valueTags(item, {
    point: ({ text, details }) => [text, ...details].join("\n"),
    agreement: ({ text }) => text,
    question: ({ text, askedBy, answer }) =>
      [
        attributed(names, askedBy, text),
        ...Option.toArray(
          Option.map(Option.fromNullable(answer), (answered) =>
            attributed(names, answered.by, answered.text),
          ),
        ),
      ].join("\n"),
    figure: (figure) => attributed(names, figure.statedBy, callSummaryItemText(figure)),
    claim: ({ text, statedBy }) => attributed(names, statedBy, text),
    concern: ({ text, raisedBy }) => attributed(names, raisedBy, text),
    idea: ({ text, by }) => attributed(names, by, text),
    lesson: ({ text }) => text,
    update: ({ text, owner }) => attributed(names, owner, text),
    quote: ({ text, by }) => attributed(names, by, text),
  });

const topicEntries = (summary: CallSummary, names: Names) => {
  const [, entries] = Array.mapAccum(
    Array.flatMap(summary.topics, ({ items }) => items),
    HashMap.empty<CallSummaryItem["_tag"], number>(),
    (seen, item) => {
      const index = Option.getOrElse(HashMap.get(seen, item._tag), () => 0);

      return [
        HashMap.set(seen, item._tag, index + 1),
        { summaryKind: item._tag, index, text: itemText(names, item), cites: item.cites },
      ] as const;
    },
  );

  return entries;
};

const summaryEntries = (summary: CallSummary, names: Names) => [
  {
    summaryKind: "overview" as const,
    index: 0,
    text: `${summary.headline}\n${summary.overview.text}`,
    cites: summary.overview.cites,
  },
  ...Array.map(
    summary.nextSteps,
    ({ owner, text, cites }, index): SummaryEntry => ({
      summaryKind: "nextStep",
      index,
      text: attributed(names, owner, text),
      cites,
    }),
  ),
  ...topicEntries(summary, names),
];

export interface BuildCallSummaryDocumentsOptions {
  readonly call: CallSummaryDocumentCall;
  readonly createdAt: number;
  readonly speakerIds: ReadonlySet<string>;
  readonly title: string;
}

export const buildCallSummaryDocuments = ({
  call,
  createdAt,
  speakerIds,
  title,
}: BuildCallSummaryDocumentsOptions) =>
  Option.match(Schema.decodeUnknownOption(CallSummarySchema)(call.summary), {
    onNone: () => Array.empty<CallsIndexDocument>(),
    onSome: (summary) =>
      Array.filterMap(
        summaryEntries(summary, participantNames(call, speakerIds)),
        ({ summaryKind, index, text, cites }) =>
          pipe(
            safeMessageText(text),
            Option.liftPredicate(String.isNonEmpty),
            Option.map(
              (safe): CallsIndexDocument => ({
                id: callSummaryDocumentId({ callId: call.id, summaryKind, index }),
                ...callDocumentBase(call, title),
                kind: "summary",
                text: safe,
                createdAt,
                speakerName: null,
                speakerMemberId: null,
                summaryKind,
                segmentSeq: Option.getOrNull(citedSeq(cites)),
                startMs: null,
                messageId: null,
              }),
            ),
          ),
      ),
  });
