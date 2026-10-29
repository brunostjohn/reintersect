import type {
  CorpusAgentChat,
  CorpusCall,
  CorpusConversation,
  CorpusDmSession,
  GoldUnit,
  StoriesCorpus,
} from "#evals/stories/corpus/types";
import type {
  EvidenceDraft,
  EvidenceMoment,
  MessageCandidate,
} from "#stories/write/evidence/types";
import { reintersectCallRef, type StoryGate } from "@reintersect/effect/schema";
import { Array, DateTime, HashMap, Option, String } from "effect";
import { corpusCallTopics } from "#evals/stories/corpus/meetings";
import {
  corpusMemoRows,
  corpusMessageContent,
  corpusMessageEvidenceText,
  corpusMessageSpeakers,
} from "#evals/stories/corpus/memos";
import { memoEvidenceTexts } from "#stories/units/memos";
import {
  agentChatUnitKey,
  callUnitKey,
  conversationUnitKey,
  dmWindowUnitKey,
} from "#stories/units/types";
import { memoMessageSpeakers } from "#stories/voice/memoSpeakers";
import { AGENT_ANSWERS_PER_SOURCE } from "#stories/write/evidence/agentAnswers";
import { CALL_TOPICS_PER_SOURCE } from "#stories/write/evidence/calls";
import { DECISIONS_PER_SOURCE } from "#stories/write/evidence/decisions";
import { isAfterSince, provenanceGate } from "#stories/write/evidence/draft";
import {
  contentExcerpt,
  cutExcerpt,
  joinSentences,
  messageExcerpt,
} from "#stories/write/evidence/excerpt";
import { keepNewestPerSource, keyEvidence, rankMessages } from "#stories/write/evidence/rank";

const CALL_URL_ORIGIN = "https://evals.reintersect.invalid/calls";

interface DraftSource {
  readonly unit: GoldUnit;
  readonly gate: StoryGate | null;
}

interface SourceIndex {
  readonly conversations: HashMap.HashMap<string, CorpusConversation>;
  readonly calls: HashMap.HashMap<string, CorpusCall>;
  readonly dms: HashMap.HashMap<string, CorpusDmSession>;
  readonly chats: HashMap.HashMap<string, CorpusAgentChat>;
}

export const corpusSourceIndex = (corpus: StoriesCorpus): SourceIndex => ({
  conversations: HashMap.fromIterable(
    Array.map(corpus.conversations, (source) => [conversationUnitKey(source.id), source] as const),
  ),
  calls: HashMap.fromIterable(
    Array.map(corpus.calls, (source) => [callUnitKey(source.id), source] as const),
  ),
  dms: HashMap.fromIterable(
    Array.map(
      corpus.dmSessions,
      (source) =>
        [
          dmWindowUnitKey({
            memberId: source.pair.memberAId,
            otherMemberId: source.pair.memberBId,
            firstMessageId: source.id,
          }),
          source,
        ] as const,
    ),
  ),
  chats: HashMap.fromIterable(
    Array.map(corpus.agentChats, (source) => [agentChatUnitKey(source.id), source] as const),
  ),
});

const at = (millis: number) => DateTime.unsafeMake(millis);

const messageCandidates = ({ unit, gate }: DraftSource, source: CorpusConversation) =>
  Array.filterMap(source.messages, (message, index) => {
    const opener = index === 0;
    const messageId = opener ? source.id : message.id;
    const memos = opener ? [] : corpusMemoRows(message);
    const content = corpusMessageContent(message);

    return Option.map(
      Option.liftPredicate(
        contentExcerpt({ content, memos: memoEvidenceTexts(memos) }),
        String.isNonEmpty,
      ),
      (excerpt): MessageCandidate => ({
        postId: source.id,
        messageId,
        replyCount: 0,
        reactionCount: 0,
        draft: {
          id: `message:${messageId}`,
          kind: "message",
          provenance: {
            kind: opener ? "post" : "reply",
            ref: messageId,
            quote: null,
            ...provenanceGate(gate),
          },
          gate,
          at: at(message.atMs),
          authorMemberId: message.authorId,
          sourceKey: unit.unitKey,
          excerpt,
          phase: null,
          speakers: memoMessageSpeakers({ content, memos }),
          ...(opener ? {} : { run: { kind: "circle" as const, teamId: source.circleId } }),
        },
      }),
    );
  });

const cardDrafts = ({ unit, gate }: DraftSource, source: CorpusConversation) =>
  Array.map(
    Option.toArray(source.whereStands),
    (line): EvidenceDraft => ({
      id: `cardLine:${source.id}`,
      kind: "cardLine",
      provenance: { kind: "post", ref: source.id, quote: null, ...provenanceGate(gate) },
      gate,
      at: at(Array.lastNonEmpty(source.messages).atMs),
      authorMemberId: null,
      sourceKey: unit.unitKey,
      excerpt: cutExcerpt(
        joinSentences([source.title, "Phase: discussing", `Where it stands: ${line}`]),
      ),
      phase: "discussing",
    }),
  );

const decisionDrafts = ({ unit, gate }: DraftSource, source: CorpusConversation) =>
  Array.map(
    Option.toArray(source.decision),
    (decision): EvidenceDraft => ({
      id: `decision:${decision.id}`,
      kind: "decision",
      provenance: { kind: "decision", ref: decision.id, quote: null, ...provenanceGate(gate) },
      gate,
      at: at(decision.atMs),
      authorMemberId: Array.headNonEmpty(source.messages).authorId,
      sourceKey: unit.unitKey,
      excerpt: cutExcerpt(joinSentences([`Decision: ${decision.title}`])),
      phase: null,
    }),
  );

const callDrafts = ({ unit, gate }: DraftSource, source: CorpusCall) =>
  Option.match(source.summary, {
    onNone: () => [],
    onSome: (summary) =>
      Array.map(
        [
          { id: `${source.id}:overview`, text: joinSentences([summary.headline]), speakers: [] },
          ...Array.map(
            Array.take(corpusCallTopics(source), CALL_TOPICS_PER_SOURCE),
            (topic, index) => ({
              id: `${source.id}:topic:${index}`,
              text: joinSentences([topic.title, ...topic.items]),
              speakers: topic.speakers,
            }),
          ),
        ],
        (piece, seq): EvidenceDraft => ({
          id: `callSegment:${piece.id}`,
          kind: "callSegment",
          provenance: {
            kind: "resource",
            provider: "reintersect",
            ref: reintersectCallRef(source.id),
            label: source.title,
            url: `${CALL_URL_ORIGIN}/${source.id}`,
            part: {
              partId: piece.id,
              kind: "transcript",
              url: null,
              author: null,
              bot: false,
              call: {
                callId: source.id,
                transcriptVersion: 0,
                segmentId: piece.id,
                seq,
                participantId: Option.getOrElse(Array.head(source.participantIds), () => source.id),
                speakerKind: "member",
                startMs: 0,
                endMs: source.endedAtMs - source.startedAtMs,
              },
            },
            quote: cutExcerpt(piece.text),
            via: null,
            ...provenanceGate(gate),
          },
          gate,
          at: at(source.endedAtMs),
          authorMemberId: null,
          sourceKey: unit.unitKey,
          excerpt: cutExcerpt(piece.text),
          phase: null,
          speakers: piece.speakers,
        }),
      ),
  });

const dmDrafts = ({ unit, gate }: DraftSource, source: CorpusDmSession) =>
  Array.filterMap(source.messages, (message) =>
    Option.map(
      Option.liftPredicate(corpusMessageEvidenceText(message), String.isNonEmpty),
      (text): EvidenceDraft => ({
        id: `dmExcerpt:${message.id}`,
        kind: "dmExcerpt",
        provenance: { kind: "dm_message", ref: message.id, quote: null, ...provenanceGate(gate) },
        gate,
        at: at(message.atMs),
        authorMemberId: message.authorId,
        sourceKey: unit.unitKey,
        excerpt: messageExcerpt(text),
        phase: null,
        speakers: corpusMessageSpeakers(message),
        run: {
          kind: "dm",
          memberIds: [source.pair.memberAId, source.pair.memberBId] as const,
        },
      }),
    ),
  );

const agentDrafts = ({ unit, gate }: DraftSource, source: CorpusAgentChat) => [
  {
    id: `agentAnswer:${source.id}:answer`,
    kind: "agentAnswer" as const,
    provenance: {
      kind: "agent_message" as const,
      ref: `${source.id}:answer`,
      quote: null,
      ...provenanceGate(gate),
    },
    gate,
    at: at(source.lastAtMs),
    authorMemberId: null,
    sourceKey: unit.unitKey,
    excerpt: cutExcerpt(source.finalAnswer),
    phase: null,
  } satisfies EvidenceDraft,
];

interface UnitDrafts {
  readonly messages: ReadonlyArray<MessageCandidate>;
  readonly moments: ReadonlyArray<EvidenceMoment>;
  readonly others: ReadonlyArray<EvidenceDraft>;
}

const NO_DRAFTS: UnitDrafts = { messages: [], moments: [], others: [] };

const conversationDrafts = (source: DraftSource, conversation: CorpusConversation): UnitDrafts => {
  const decisions = decisionDrafts(source, conversation);

  return {
    messages: messageCandidates(source, conversation),
    moments: Array.map(decisions, (draft) => ({
      postId: conversation.id,
      at: draft.at,
      messageIds: [],
    })),
    others: [
      ...cardDrafts(source, conversation),
      ...keepNewestPerSource(decisions, DECISIONS_PER_SOURCE),
    ],
  };
};

const unitDrafts = (index: SourceIndex, source: DraftSource) => {
  const key = source.unit.unitKey;

  return Option.firstSomeOf([
    Option.map(HashMap.get(index.conversations, key), (conversation) =>
      conversationDrafts(source, conversation),
    ),
    Option.map(
      HashMap.get(index.calls, key),
      (call): UnitDrafts => ({
        ...NO_DRAFTS,
        others: callDrafts(source, call),
      }),
    ),
    Option.map(
      HashMap.get(index.dms, key),
      (dm): UnitDrafts => ({
        ...NO_DRAFTS,
        others: dmDrafts(source, dm),
      }),
    ),
    Option.map(
      HashMap.get(index.chats, key),
      (chat): UnitDrafts => ({
        ...NO_DRAFTS,
        others: Array.take(agentDrafts(source, chat), AGENT_ANSWERS_PER_SOURCE),
      }),
    ),
  ]).pipe(Option.getOrElse(() => NO_DRAFTS));
};

export interface CorpusEvidenceOptions {
  readonly index: SourceIndex;
  readonly units: ReadonlyArray<GoldUnit>;
  readonly since: Option.Option<DateTime.Utc>;
  readonly until: Option.Option<DateTime.Utc>;
}

export const corpusEvidenceDrafts = ({ index, units, since, until }: CorpusEvidenceOptions) => {
  const inWindow = (draft: EvidenceDraft) =>
    isAfterSince(since, DateTime.toDate(draft.at)) &&
    Option.match(until, {
      onNone: () => true,
      onSome: (end) => DateTime.lessThanOrEqualTo(draft.at, end),
    });
  const drafts = Array.map(units, (unit) =>
    unitDrafts(index, { unit, gate: Option.getOrNull(unit.gate) }),
  );

  return [
    ...rankMessages({
      messages: Array.filter(
        Array.flatMap(drafts, ({ messages }) => messages),
        ({ draft }) => inWindow(draft),
      ),
      moments: Array.flatMap(drafts, ({ moments }) => moments),
      waitingOn: [],
    }),
    ...Array.filter(
      Array.flatMap(drafts, ({ others }) => others),
      inWindow,
    ),
  ];
};

export const corpusEvidence = (options: CorpusEvidenceOptions) =>
  keyEvidence(corpusEvidenceDrafts(options));
