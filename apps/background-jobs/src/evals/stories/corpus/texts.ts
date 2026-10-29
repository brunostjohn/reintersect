import type { CorpusSources, SourceText } from "#evals/stories/corpus/types";
import { Array, Option } from "effect";
import { corpusMessageUnitText } from "#evals/stories/corpus/memos";
import {
  agentChatUnitKey,
  callUnitKey,
  codingSessionUnitKey,
  conversationUnitKey,
  dmWindowUnitKey,
} from "#stories/units/types";

const joined = (parts: ReadonlyArray<string>) => Array.join(parts, "\n");

export const corpusSourceTexts = (sources: CorpusSources): ReadonlyArray<SourceText> => [
  ...Array.map(sources.conversations, (source) => ({
    unitKey: conversationUnitKey(source.id),
    text: joined([
      source.title,
      ...Option.toArray(source.whereStands),
      ...Option.toArray(source.agreed),
      ...Option.toArray(Option.map(source.decision, ({ title }) => title)),
      ...Array.map(source.messages, corpusMessageUnitText),
    ]),
  })),
  ...Array.map(sources.calls, (source) => ({
    unitKey: callUnitKey(source.id),
    text: joined([
      source.title,
      ...Option.match(source.summary, {
        onNone: () => [],
        onSome: ({ headline, topics }) => [
          headline,
          ...Array.flatMap(topics, ({ title, items }) => [
            title,
            ...Array.map(items, ({ text }) => text),
          ]),
        ],
      }),
    ]),
  })),
  ...Array.map(sources.dmSessions, (source) => ({
    unitKey: dmWindowUnitKey({
      memberId: source.pair.memberAId,
      otherMemberId: source.pair.memberBId,
      firstMessageId: source.id,
    }),
    text: joined(Array.map(source.messages, corpusMessageUnitText)),
  })),
  ...Array.map(sources.agentChats, (source) => ({
    unitKey: agentChatUnitKey(source.id),
    text: joined([source.title, source.summary, source.firstUserMessage, source.finalAnswer]),
  })),
  ...Array.map(sources.codingSessions, (source) => ({
    unitKey: codingSessionUnitKey(source.id),
    text: joined([source.repository, source.branch, ...source.prompts]),
  })),
];
