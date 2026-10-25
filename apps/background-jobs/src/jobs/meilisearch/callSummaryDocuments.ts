import type {
  CallSummary,
  CallSummaryItem,
  ProbableParticipant,
  SummarySegmentSpeaker,
} from "@reintersect/calls";
import type {
  CallParticipantDisplaySource,
  SummaryHandleParticipant,
} from "@reintersect/effect/calls";
import type { CallSummaryDocumentKind, CallsIndexDocument } from "@reintersect/effect/types";
import type { CallDocumentCall } from "./callTranscriptDocuments";
import {
  CallSummarySchema,
  callSummaryItemText,
  callSummaryOwnerName,
  resolveSummaryHandles,
  segmentCiteSeqs,
  summaryItemProbable,
} from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { displayNameForParticipant } from "@reintersect/effect/calls";
import { callSummaryDocumentId } from "@reintersect/effect/services";
import { Array, HashMap, Match, Option, pipe, Schema, String } from "effect";
import { safeMessageText } from "./agentMessageText";
import { callDocumentBase } from "./callTranscriptDocuments";

const CITE_PATTERN = /^s(\d+)$/u;

export type CallSummaryParticipant = Omit<SummaryHandleParticipant, "personMemberId"> &
  CallParticipantDisplaySource &
  Pick<ProbableParticipant, "voiceResolution"> & {
    readonly person: { readonly name: string; readonly memberId: string | null } | null;
  };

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

interface Credits {
  readonly names: HashMap.HashMap<string, string>;
  readonly probable: (handle: string, cites: ReadonlyArray<string>) => boolean;
}

const citedSeq = (cites: ReadonlyArray<string>) =>
  pipe(
    Array.head(cites),
    Option.flatMapNullable((cite) => CITE_PATTERN.exec(cite)?.[1]),
    Option.map(Number),
  );

interface SummaryCreditsOptions {
  readonly call: CallSummaryDocumentCall;
  readonly summary: CallSummary;
  readonly segments: ReadonlyArray<SummarySegmentSpeaker>;
}

const summaryCredits = ({ call, summary, segments }: SummaryCreditsOptions): Credits => {
  const handles = resolveSummaryHandles({
    participants: Array.map(call.participants, (participant) => ({
      ...participant,
      personMemberId: participant.person?.memberId ?? null,
    })),
    speakerIds: new Set(Array.map(segments, ({ participantId }) => participantId)),
    stored: summary.handles,
  });

  return {
    names: HashMap.fromIterable(
      Array.filterMap(call.participants, (participant) =>
        Option.map(
          Option.fromNullable(handles.get(participant.id)),
          (handle) => [handle, displayNameForParticipant(participant)] as const,
        ),
      ),
    ),
    probable: (handle, cites) =>
      summaryItemProbable({
        handle,
        segmentSeqs: segmentCiteSeqs(cites),
        handles,
        participants: call.participants,
        segments,
      }),
  };
};

interface AttributedOptions {
  readonly credits: Credits;
  readonly handle: string | null;
  readonly cites: ReadonlyArray<string>;
  readonly text: string;
}

const attributed = ({ credits, handle, cites, text }: AttributedOptions) =>
  Option.match(
    callSummaryOwnerName({
      owner: handle,
      nameOf: (known) =>
        Option.map(HashMap.get(credits.names, known), (name) =>
          credits.probable(known, cites) ? m.calls_recap_owner_probably({ name }) : name,
        ),
      reintersect: m.common_labels_reintersect(),
    }),
    { onNone: () => text, onSome: (name) => `${name}: ${text}` },
  );

const itemText = (credits: Credits, item: CallSummaryItem) => {
  const by = (handle: string | null, text: string) =>
    attributed({ credits, handle, cites: item.cites, text });

  return Match.valueTags(item, {
    point: ({ text, details }) => [text, ...details].join("\n"),
    agreement: ({ text }) => text,
    question: ({ text, askedBy, answer }) =>
      [
        by(askedBy, text),
        ...Option.toArray(
          Option.map(Option.fromNullable(answer), (answered) => by(answered.by, answered.text)),
        ),
      ].join("\n"),
    figure: (figure) => by(figure.statedBy, callSummaryItemText(figure)),
    claim: ({ text, statedBy }) => by(statedBy, text),
    concern: ({ text, raisedBy }) => by(raisedBy, text),
    idea: ({ text, by: idea }) => by(idea, text),
    lesson: ({ text }) => text,
    update: ({ text, owner }) => by(owner, text),
    quote: ({ text, by: quoted }) => by(quoted, text),
  });
};

const topicEntries = (summary: CallSummary, credits: Credits) => {
  const [, entries] = Array.mapAccum(
    Array.flatMap(summary.topics, ({ items }) => items),
    HashMap.empty<CallSummaryItem["_tag"], number>(),
    (seen, item) => {
      const index = Option.getOrElse(HashMap.get(seen, item._tag), () => 0);

      return [
        HashMap.set(seen, item._tag, index + 1),
        { summaryKind: item._tag, index, text: itemText(credits, item), cites: item.cites },
      ] as const;
    },
  );

  return entries;
};

const summaryEntries = (summary: CallSummary, credits: Credits) => [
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
      text: attributed({ credits, handle: owner, cites, text }),
      cites,
    }),
  ),
  ...topicEntries(summary, credits),
];

export interface BuildCallSummaryDocumentsOptions {
  readonly call: CallSummaryDocumentCall;
  readonly createdAt: number;
  readonly segments: ReadonlyArray<SummarySegmentSpeaker>;
  readonly title: string;
}

export const buildCallSummaryDocuments = ({
  call,
  createdAt,
  segments,
  title,
}: BuildCallSummaryDocumentsOptions) =>
  Option.match(Schema.decodeUnknownOption(CallSummarySchema)(call.summary), {
    onNone: () => Array.empty<CallsIndexDocument>(),
    onSome: (summary) =>
      Array.filterMap(
        summaryEntries(summary, summaryCredits({ call, summary, segments })),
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
                speakerProbable: false,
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
