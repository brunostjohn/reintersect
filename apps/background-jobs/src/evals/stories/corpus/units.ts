import type {
  CorpusAgentChat,
  CorpusCall,
  CorpusCodingSession,
  CorpusConversation,
  CorpusDmSession,
  CorpusPair,
  CorpusSources,
  CorpusUnitFacts,
  CorpusUnitGold,
} from "#evals/stories/corpus/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { Array, HashMap, HashSet, Option } from "effect";
import { corpusCallTopics } from "#evals/stories/corpus/meetings";
import { corpusMessageUnitText } from "#evals/stories/corpus/memos";
import { ungatedCircleIds } from "#evals/stories/corpus/people";
import {
  gateOfAgentChat,
  gateOfCall,
  gateOfCodingSession,
  gateOfConversation,
  gateOfDmWindow,
} from "#stories/access/gateOf";
import { codingSessionPrompts } from "#stories/units/codingPrompts";
import { sessionizeDmMessages } from "#stories/units/dmWindow";
import { storyUnitOf } from "#stories/units/draft";
import {
  agentChatEligibility,
  callEligibility,
  codingSessionEligibility,
  conversationEligibility,
  dmWindowEligibility,
} from "#stories/units/eligibility";
import {
  agentChatUnitText,
  CONVERSATION_TEXT_MESSAGES,
  callUnitText,
  codingSessionUnitText,
  conversationUnitText,
  dmWindowUnitText,
} from "#stories/units/text";
import {
  agentChatUnitKey,
  callUnitKey,
  codingSessionUnitKey,
  conversationUnitKey,
  dmWindowUnitKey,
} from "#stories/units/types";

interface UnitContext {
  readonly facts: CorpusUnitFacts;
  readonly ungated: HashSet.HashSet<string>;
}

const contextOf = (facts: CorpusUnitFacts) => ({
  facts,
  ungated: HashSet.fromIterable(ungatedCircleIds(facts)),
});

const conversationUnit = ({ facts, ungated }: UnitContext, source: CorpusConversation) =>
  storyUnitOf({
    organizationId: facts.organizationId,
    kind: "conversation",
    sourceKey: conversationUnitKey(source.id),
    sourceId: source.id,
    gate: gateOfConversation({ teamId: source.circleId }, ungated),
    eligibility: conversationEligibility({ merged: false }),
    text: conversationUnitText({
      title: source.title,
      whereStands: source.whereStands,
      agreedStatement: source.agreed,
      decisionTitle: Option.map(source.decision, ({ title }) => title),
      messages: Array.map(
        Array.take(source.messages, 1 + CONVERSATION_TEXT_MESSAGES),
        corpusMessageUnitText,
      ),
    }),
    startedAt: new Date(Array.headNonEmpty(source.messages).atMs),
    lastActivityAt: new Date(Array.lastNonEmpty(source.messages).atMs),
    participantIds: Array.map(source.messages, ({ authorId }) => authorId),
    entityKeys: source.entityKeys,
    resourceKeys: source.resourceKeys,
  });

const callUnit = ({ facts, ungated }: UnitContext, source: CorpusCall) =>
  storyUnitOf({
    organizationId: facts.organizationId,
    kind: "call",
    sourceKey: callUnitKey(source.id),
    sourceId: source.id,
    gate: gateOfCall(source.place, ungated),
    eligibility: callEligibility({ summarized: Option.isSome(source.summary) }),
    text: callUnitText({
      title: Option.some(source.title),
      headline: Option.map(source.summary, ({ headline }) => headline),
      topics: corpusCallTopics(source),
    }),
    startedAt: new Date(source.startedAtMs),
    lastActivityAt: new Date(source.endedAtMs),
    participantIds: source.participantIds,
    entityKeys: source.entityKeys,
    resourceKeys: [],
  });

interface DmPairUnitsOptions {
  readonly context: UnitContext;
  readonly pair: CorpusPair;
}

const sessionKeys = (sessions: ReadonlyArray<CorpusDmSession>) =>
  HashMap.fromIterable(Array.map(sessions, (session) => [session.id, session] as const));

const dmPairUnits = ({ context, pair }: DmPairUnitsOptions) => {
  const sessions = Array.filter(
    context.facts.dmSessions,
    (session) =>
      session.pair.memberAId === pair.memberAId && session.pair.memberBId === pair.memberBId,
  );
  const byFirstMessage = sessionKeys(sessions);
  const members = { memberAId: pair.memberAId, memberBId: pair.memberBId };

  return Array.map(
    sessionizeDmMessages(
      Array.map(
        Array.flatMap(sessions, ({ messages }) => messages),
        (message) => ({ ...message, text: corpusMessageUnitText(message) }),
      ),
    ),
    (window) => {
      const session = HashMap.get(byFirstMessage, window.firstMessageId);

      return storyUnitOf({
        organizationId: context.facts.organizationId,
        kind: "dmWindow",
        sourceKey: dmWindowUnitKey({
          memberId: pair.memberAId,
          otherMemberId: pair.memberBId,
          firstMessageId: window.firstMessageId,
        }),
        sourceId: window.firstMessageId,
        gate: gateOfDmWindow(members),
        eligibility: dmWindowEligibility(window, members),
        text: dmWindowUnitText({
          pairLines: [],
          messages: Array.map(window.messages, ({ text }) => text),
        }),
        startedAt: new Date(window.startedAtMs),
        lastActivityAt: new Date(window.lastAtMs),
        participantIds: Array.map(window.messages, ({ authorId }) => authorId),
        entityKeys: Option.match(session, { onNone: () => [], onSome: (each) => each.entityKeys }),
        resourceKeys: Option.match(session, {
          onNone: () => [],
          onSome: (each) => each.resourceKeys,
        }),
      });
    },
  );
};

const shareOf = ({ facts, ungated }: UnitContext, teamId: string) => ({
  teamId,
  activeMemberCount: Option.match(
    Array.findFirst(
      facts.circles,
      (circle) => circle.id === teamId && !HashSet.has(ungated, teamId),
    ),
    { onNone: () => 0, onSome: ({ memberIds }) => memberIds.length },
  ),
});

const agentChatUnit = ({ facts, ungated }: UnitContext, source: CorpusAgentChat) =>
  storyUnitOf({
    organizationId: facts.organizationId,
    kind: "agentChat",
    sourceKey: agentChatUnitKey(source.id),
    sourceId: source.id,
    gate: gateOfAgentChat(
      {
        agentConversationId: source.id,
        shares: Array.map(source.sharedCircleIds, (teamId) => shareOf({ facts, ungated }, teamId)),
      },
      ungated,
    ),
    eligibility: agentChatEligibility({ deleted: false, purpose: "chat", answered: true }),
    text: agentChatUnitText({
      title: Option.some(source.title),
      summary: Option.some(source.summary),
      firstUserMessage: Option.some(source.firstUserMessage),
      finalAnswer: Option.some(source.finalAnswer),
    }),
    startedAt: new Date(source.startedAtMs),
    lastActivityAt: new Date(source.lastAtMs),
    participantIds: [source.ownerId, ...source.sharedMemberIds],
    entityKeys: source.entityKeys,
    resourceKeys: source.resourceKeys,
  });

const codingSessionUnit = ({ facts }: UnitContext, source: CorpusCodingSession) => {
  const prompts = codingSessionPrompts(Array.map(source.prompts, (text, seq) => ({ seq, text })));

  return storyUnitOf({
    organizationId: facts.organizationId,
    kind: "codingSession",
    sourceKey: codingSessionUnitKey(source.id),
    sourceId: source.id,
    gate: gateOfCodingSession({ memberId: source.memberId }),
    eligibility: codingSessionEligibility({
      prompted: Array.isNonEmptyReadonlyArray(prompts),
      answered: true,
    }),
    text: codingSessionUnitText(prompts),
    startedAt: new Date(source.startedAtMs),
    lastActivityAt: new Date(source.lastAtMs),
    participantIds: [source.memberId],
    entityKeys: source.entityKeys,
    resourceKeys: [],
  });
};

export const corpusStoryUnits = (facts: CorpusUnitFacts): ReadonlyArray<LoadedStoryUnit> => {
  const context = contextOf(facts);

  return [
    ...Array.map(facts.conversations, (source) => conversationUnit(context, source)),
    ...Array.map(facts.calls, (source) => callUnit(context, source)),
    ...Array.flatMap(facts.pairs, (pair) => dmPairUnits({ context, pair })),
    ...Array.map(facts.agentChats, (source) => agentChatUnit(context, source)),
    ...Array.map(facts.codingSessions, (source) => codingSessionUnit(context, source)),
  ];
};

export const sourceGoldByUnitKey = (sources: CorpusSources) =>
  HashMap.fromIterable<string, CorpusUnitGold>([
    ...Array.map(sources.conversations, ({ id, gold }) => [conversationUnitKey(id), gold] as const),
    ...Array.map(sources.calls, ({ id, gold }) => [callUnitKey(id), gold] as const),
    ...Array.map(
      sources.dmSessions,
      ({ id, pair, gold }) =>
        [
          dmWindowUnitKey({
            memberId: pair.memberAId,
            otherMemberId: pair.memberBId,
            firstMessageId: id,
          }),
          gold,
        ] as const,
    ),
    ...Array.map(sources.agentChats, ({ id, gold }) => [agentChatUnitKey(id), gold] as const),
    ...Array.map(
      sources.codingSessions,
      ({ id, gold }) => [codingSessionUnitKey(id), gold] as const,
    ),
  ]);
