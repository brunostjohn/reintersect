import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryEvidenceSpeaker } from "#stories/voice/types";
import type { EvidenceDraft, EvidenceLoadOptions } from "./types.ts";
import { type CallSummary, CallSummarySchema } from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { type Prisma, PrismaService } from "@reintersect/database";
import {
  getCallRecapPermalink,
  getDmCallRecapPermalink,
  reintersectCallRef,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { ProvenanceCallMetadataSchema } from "@reintersect/tiptap/isomorphic";
import { Array, DateTime, Effect, HashMap, Option, pipe, Schema, String } from "effect";
import { SEGMENT_SELECT as CALL_SEGMENT_SELECT } from "#memory/callSelect";
import { timelineOrigin } from "#memory/callTurns";
import {
  CALL_SPEAKER_SELECT,
  callSpeakersOf,
  citationAuthor,
  distinctSpeakers,
  provenanceSpeakerKind,
} from "#stories/voice/speakers";
import {
  creditedItemText,
  itemSpeaker,
  summaryHandleSpeakers,
} from "#stories/voice/summarySpeakers";
import { keysOf, provenanceGate, sourcesBy } from "./draft.ts";
import { cutExcerpt, joinSentences } from "./excerpt.ts";

export const CALL_TOPICS_PER_SOURCE = 8;

const SEGMENT_CITE = /^s(\d+)$/;

export const CALL_SELECT = {
  id: true,
  title: true,
  origin: true,
  postId: true,
  dmMemberAId: true,
  createdAt: true,
  startedAt: true,
  timelineOriginMs: true,
  transcriptVersion: true,
  summary: true,
  summaryTranscriptVersion: true,
  team: { select: { slug: true } },
  participants: { select: CALL_SPEAKER_SELECT },
} satisfies Prisma.CallSelect;

type CallRow = Prisma.CallGetPayload<{ select: typeof CALL_SELECT }>;

export const SEGMENT_SELECT = {
  ...CALL_SEGMENT_SELECT,
  callId: true,
} satisfies Prisma.CallTranscriptSegmentSelect;

type SegmentRow = Prisma.CallTranscriptSegmentGetPayload<{ select: typeof SEGMENT_SELECT }>;

type CallSpeakers = HashMap.HashMap<string, StoryEvidenceSpeaker>;

interface CallProvenanceInput {
  readonly call: CallRow;
  readonly segment: SegmentRow;
  readonly gate: StoryGate | null;
  readonly speakers: CallSpeakers;
}

const citedSeq = (cites: ReadonlyArray<string>) =>
  Array.findFirst(cites, (cite) =>
    Option.map(Option.fromNullable(SEGMENT_CITE.exec(cite)), ([, seq]) => Number(seq)),
  );

const piecesOf = (call: CallRow, summary: CallSummary) => {
  const speakers = summaryHandleSpeakers({ summary, participants: call.participants });

  return Array.getSomes([
    Option.map(citedSeq(summary.overview.cites), (seq) => ({
      id: `${call.id}:overview`,
      text: joinSentences([summary.headline, summary.overview.text]),
      seq,
      credited: Array.empty<StoryEvidenceSpeaker>(),
    })),
    ...Array.map(Array.take(summary.topics, CALL_TOPICS_PER_SOURCE), (topic, index) =>
      Option.map(citedSeq(Array.flatMap(topic.items, ({ cites }) => cites)), (seq) => ({
        id: `${call.id}:topic:${index}`,
        text: joinSentences([
          topic.title,
          ...Array.map(topic.items, (item) => creditedItemText(speakers, item)),
        ]),
        seq,
        credited: Array.getSomes(Array.map(topic.items, (item) => itemSpeaker(speakers, item))),
      })),
    ),
  ]);
};

const callLabel = ({ title, origin }: CallRow) =>
  title?.trim() ||
  m.calls_recap_call_title_fallback({ noun: origin === "room" ? "meeting" : "call" });

const callLinks = (call: CallRow, seq: number) => {
  const recap = {
    segment: seq,
    transcriptVersion: call.transcriptVersion,
    pane: "transcript" as const,
    source: "citation",
  };

  return Option.orElse(
    Option.map(
      Option.all({
        postId: Option.fromNullable(call.postId),
        teamSlug: Option.fromNullable(call.team?.slug),
      }),
      ({ postId, teamSlug }) => ({
        url: getCallRecapPermalink({ origin: appUrl, callId: call.id, postId, teamSlug }),
        partUrl: getCallRecapPermalink({
          origin: appUrl,
          callId: call.id,
          postId,
          teamSlug,
          ...recap,
        }),
      }),
    ),
    () =>
      Option.map(Option.fromNullable(call.dmMemberAId), (personId) => ({
        url: getDmCallRecapPermalink({ origin: appUrl, callId: call.id, personId }),
        partUrl: getDmCallRecapPermalink({ origin: appUrl, callId: call.id, personId, ...recap }),
      })),
  );
};

export const segmentSpeakers = (speakers: CallSpeakers, segment: SegmentRow) =>
  Option.toArray(HashMap.get(speakers, segment.participantId));

export const callProvenance = ({ call, segment, gate, speakers }: CallProvenanceInput) =>
  pipe(
    Option.all({
      participant: Array.findFirst(call.participants, ({ id }) => id === segment.participantId),
      links: callLinks(call, segment.seq),
      quote: Option.liftPredicate(cutExcerpt(segment.text), String.isNonEmpty),
    }),
    Option.flatMap(({ participant, links, quote }) =>
      Option.map(
        Option.liftPredicate(
          {
            callId: call.id,
            transcriptVersion: call.transcriptVersion,
            segmentId: segment.id,
            seq: segment.seq,
            participantId: segment.participantId,
            speakerKind: provenanceSpeakerKind(participant),
            startMs: segment.startMs,
            endMs: segment.endMs,
          },
          Schema.is(ProvenanceCallMetadataSchema),
        ),
        (metadata) => ({ participant, links, quote, metadata }),
      ),
    ),
    Option.map(({ participant, links, quote, metadata }) => ({
      kind: "resource" as const,
      provider: "reintersect" as const,
      ref: reintersectCallRef(call.id),
      label: callLabel(call),
      url: links.url,
      part: {
        partId: segment.id,
        kind: "transcript" as const,
        url: links.partUrl,
        author: Option.getOrNull(Option.map(HashMap.get(speakers, participant.id), citationAuthor)),
        bot: participant.kind === "agent",
        call: metadata,
      },
      quote,
      via: null,
      ...provenanceGate(gate),
    })),
  );

const changedSince = (since: EvidenceLoadOptions["since"]) =>
  Option.match(since, {
    onNone: () => ({ summaryAt: { not: null } }),
    onSome: (at) => ({
      OR: [
        { summaryAt: { gt: DateTime.toDate(at) } },
        {
          summaryAt: { not: null },
          participants: { some: { voiceLabeledAt: { gt: DateTime.toDate(at) } } },
        },
      ],
    }),
  }) satisfies Prisma.CallWhereInput;

export const loadCallEvidence = Effect.fn("stories.write.evidence.calls")(function* ({
  organizationId,
  sources,
  since,
}: EvidenceLoadOptions) {
  const db = yield* PrismaService;

  const byCall = sourcesBy(
    Array.filter(sources, ({ kind }) => kind === "call"),
    ({ callId }) => callId,
  );
  const callIds = keysOf(byCall);

  if (!Array.isNonEmptyReadonlyArray(callIds)) return Array.empty<EvidenceDraft>();

  const calls = yield* db.call.findMany({
    where: { id: { in: callIds }, organizationId, recapDeletedAt: null, ...changedSince(since) },
    select: CALL_SELECT,
  });

  const summarized = Array.filterMap(calls, (call) =>
    Option.all({
      source: HashMap.get(byCall, call.id),
      pieces: Option.map(
        Option.filter(
          Schema.decodeUnknownOption(CallSummarySchema)(call.summary),
          () => call.summaryTranscriptVersion === call.transcriptVersion,
        ),
        (summary) => piecesOf(call, summary),
      ),
    }).pipe(
      Option.map(({ source, pieces }) => ({
        call,
        source,
        pieces,
        speakers: callSpeakersOf(call.participants),
      })),
    ),
  );
  const cited = Array.filter(summarized, ({ pieces }) => Array.isNonEmptyReadonlyArray(pieces));

  if (!Array.isNonEmptyReadonlyArray(cited)) return Array.empty<EvidenceDraft>();

  const segments = yield* db.callTranscriptSegment.findMany({
    where: {
      OR: Array.map(cited, ({ call, pieces }) => ({
        callId: call.id,
        transcriptVersion: call.transcriptVersion,
        seq: { in: Array.dedupe(Array.map(pieces, ({ seq }) => seq)) },
      })),
    },
    select: SEGMENT_SELECT,
  });

  const segmentAt = HashMap.fromIterable(
    Array.map(segments, (segment) => [`${segment.callId}:${segment.seq}`, segment] as const),
  );

  return Array.flatMap(cited, ({ call, source, pieces, speakers }) =>
    Array.filterMap(pieces, (piece) =>
      pipe(
        HashMap.get(segmentAt, `${call.id}:${piece.seq}`),
        Option.flatMap((segment) =>
          Option.map(
            callProvenance({ call, segment, gate: source.gate, speakers }),
            (provenance) => ({
              id: `callSegment:${piece.id}`,
              kind: "callSegment" as const,
              provenance,
              gate: source.gate,
              at: DateTime.unsafeFromDate(new Date(timelineOrigin(call) + segment.startMs)),
              authorMemberId: null,
              sourceKey: source.sourceKey,
              excerpt: cutExcerpt(piece.text),
              phase: null,
              speakers: distinctSpeakers([
                ...segmentSpeakers(speakers, segment),
                ...piece.credited,
              ]),
            }),
          ),
        ),
      ),
    ),
  );
});
