import type { LoadSourceReaderFactsOptions, SourceReaderFacts } from "./types.ts";
import { PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import {
  agentChatStoryGate,
  circleStoryGate,
  ParsedStoryGate,
  parseStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { readersOfGates } from "#stories/access/readers";

const chatIdOf = (gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: () => Option.none<string>(),
    Pair: () => Option.none<string>(),
    AgentChat: ({ agentConversationId }) => Option.some(agentConversationId),
    Member: () => Option.none<string>(),
  });

export const circleIdOf = (gate: StoryGate) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: ({ teamId }) => Option.some(teamId),
    Pair: () => Option.none<string>(),
    AgentChat: () => Option.none<string>(),
    Member: () => Option.none<string>(),
  });

export const loadSourceReaderFacts = Effect.fn("memory.sourceNarrowing.readers")(function* ({
  organizationId,
  memories,
  activeMemberCount,
}: LoadSourceReaderFactsOptions) {
  const db = yield* PrismaService;

  const sources = Array.dedupe(Array.flatMap(memories, ({ sources: gates }) => gates));
  const chatIds = Array.filterMap(sources, chatIdOf);
  const chats = yield* db.memberAgentConversation.findMany({
    where: { id: { in: chatIds }, organizationId, deletedAt: null, parentId: null },
    select: {
      id: true,
      sharedWithCircles: {
        where: { permission: { in: READABLE_SHARE_PERMISSIONS }, team: { orgId: organizationId } },
        select: { teamId: true },
      },
    },
  });
  const sharedCircleIds = HashMap.fromIterable(
    Array.map(
      chats,
      ({ id, sharedWithCircles }) =>
        [agentChatStoryGate(id), Array.map(sharedWithCircles, ({ teamId }) => teamId)] as const,
    ),
  );
  const scopeCircleIds = Array.filterMap(memories, ({ scope }) =>
    pipe(
      scope,
      Option.flatMap((current) =>
        current.kind === "circle" ? Option.some(current.teamId) : Option.none(),
      ),
    ),
  );
  const circleIds = Array.dedupe([
    ...Array.filterMap(sources, circleIdOf),
    ...scopeCircleIds,
    ...Array.flatMap(chats, ({ sharedWithCircles }) =>
      Array.map(sharedWithCircles, ({ teamId }) => teamId),
    ),
  ]);

  const readers = yield* readersOfGates({
    organizationId,
    gates: [
      ...Array.map(circleIds, circleStoryGate),
      ...Array.map(chats, ({ id }) => agentChatStoryGate(id)),
    ],
  });

  yield* Effect.annotateCurrentSpan({
    "memory.narrow.source_chats": chats.length,
    "memory.narrow.missing_chats": chatIds.length - chats.length,
    "memory.narrow.circles": circleIds.length,
  });

  return { readers, sharedCircleIds, activeMemberCount } satisfies SourceReaderFacts;
});
