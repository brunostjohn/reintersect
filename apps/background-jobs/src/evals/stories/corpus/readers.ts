import type { CorpusPeople, CorpusSources } from "#evals/stories/corpus/types";
import { ParsedStoryGate, parseStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";

type ReaderFacts = CorpusPeople & Pick<CorpusSources, "agentChats">;

const circleReaders = (facts: ReaderFacts, teamId: string) =>
  pipe(
    Array.findFirst(facts.circles, (circle) => circle.id === teamId),
    Option.match({ onNone: () => [], onSome: ({ memberIds }) => memberIds }),
  );

const agentChatReaders = (facts: ReaderFacts, agentConversationId: string) =>
  pipe(
    Array.findFirst(facts.agentChats, (chat) => chat.id === agentConversationId),
    Option.match({
      onNone: () => [],
      onSome: (chat) =>
        Array.dedupe([
          chat.ownerId,
          ...chat.sharedMemberIds,
          ...Array.flatMap(chat.sharedCircleIds, (teamId) => circleReaders(facts, teamId)),
        ]),
    }),
  );

export const gateReaders = (facts: ReaderFacts, gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: ({ teamId }) => circleReaders(facts, teamId),
    Pair: ({ memberAId, memberBId }) => [memberAId, memberBId],
    AgentChat: ({ agentConversationId }) => agentChatReaders(facts, agentConversationId),
    Member: ({ memberId }) => [memberId],
  });

export interface PassesGateOptions {
  readonly facts: ReaderFacts;
  readonly memberId: string;
  readonly gate: StoryGate;
}

export const memberPassesGate = ({ facts, memberId, gate }: PassesGateOptions) =>
  Array.contains(gateReaders(facts, gate), memberId);

export interface GatesPassedOptions {
  readonly facts: ReaderFacts;
  readonly memberId: string;
  readonly gates: ReadonlyArray<StoryGate>;
}

export const gatesPassedBy = ({ facts, memberId, gates }: GatesPassedOptions) =>
  Array.filter(Array.dedupe(gates), (gate) => memberPassesGate({ facts, memberId, gate }));
