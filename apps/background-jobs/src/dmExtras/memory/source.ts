import type {
  MemoryExtractionSource,
  MemoryNewMessageSource,
  MemoryPersonSource,
  MemoryScope,
} from "@reintersect/agent-memory";
import type { JSONContent } from "@tiptap/core";
import type { DmMessageRow } from "#dmExtras/load";
import type { DmPair } from "#dmExtras/types";
import { AgentMemory, pairMemoryScope, scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { profileName } from "@reintersect/effect/utils";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { existingMemorySources, memoryDedupFacts } from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { observedOnFor } from "#memory/observedOn";
import { safeChatText } from "#memory/rawChatSource";
import { UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

const PAIR_CIRCLE_HANDLE = "c1";

export const pairPlaceholderTeamId = (pair: DmPair) =>
  `dm-pair-${pair.memberAId}-${pair.memberBId}`;

export const pairCircleScope = (pair: DmPair): MemoryScope => ({
  kind: "circle",
  organizationId: pair.organizationId,
  teamId: pairPlaceholderTeamId(pair),
});

export const pairScopeOf = (pair: DmPair) =>
  pairMemoryScope({
    organizationId: pair.organizationId,
    memberIds: [pair.memberAId, pair.memberBId],
  });

export interface BuildPairMemorySourceOptions {
  readonly pair: DmPair;
  readonly rows: ReadonlyArray<DmMessageRow>;
  readonly currentDate: string;
}

export const buildPairMemorySource = Effect.fn("dmExtras.memory.source")(function* ({
  pair,
  rows,
  currentDate,
}: BuildPairMemorySourceOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const organization = yield* db.organization.findUniqueOrThrow({
    where: { id: pair.organizationId },
    select: { name: true },
  });
  const members = yield* db.member.findMany({
    where: { id: { in: [pair.memberAId, pair.memberBId] }, organizationId: pair.organizationId },
    select: { id: true, timeZone: true, user: { select: { firstName: true, lastName: true } } },
  });
  const handled = Array.map(members, (member, index) => ({ handle: `m${index + 1}`, member }));
  const handleByMemberId = HashMap.fromIterable(
    Array.map(handled, ({ handle, member }) => [member.id, handle] as const),
  );
  const memberById = HashMap.fromIterable(
    Array.map(members, (member) => [member.id, member] as const),
  );
  const directory = yield* buildMemoryMemberDirectory({
    excludedMemberIds: Array.map(members, ({ id }) => id),
    handleOffset: members.length,
    organizationId: pair.organizationId,
  });
  const entries = Array.filterMap(rows, (row) => {
    const text = safeChatText(plainTextFromContent(row.content as JSONContent));
    const timeZone = pipe(
      HashMap.get(memberById, row.fromMemberId),
      Option.flatMap(({ timeZone: zone }) => Option.fromNullable(zone)),
      Option.getOrUndefined,
    );

    return Option.liftPredicate(
      {
        authorMemberId: row.fromMemberId,
        messageId: row.id,
        observedOn: observedOnFor(row.createdAt, timeZone),
        text,
      },
      () => text !== "",
    );
  });
  const capped = capMemoryWindow({ budgetChars: MEMORY_WINDOW_MAX_CHARS, entries });
  const pairScope = pairScopeOf(pair);
  const groups = yield* agentMemory.findDedupCandidates({
    facts: memoryDedupFacts(
      Array.map(capped.entries, ({ text }) => ({ context: false, role: "person" as const, text })),
      [pairScope],
    ),
    organizationId: pair.organizationId,
  });
  const { existingMemories, memoryIds } = existingMemorySources(groups, {
    circleHandles: HashMap.empty(),
    memberHandles: handleByMemberId,
    repositoryHandles: HashMap.empty(),
    pairHandles: HashMap.make([scopeKey(pairScope), PAIR_CIRCLE_HANDLE]),
  });
  const names = Array.map(handled, ({ member }) => profileName(member.user) || UNNAMED_MEMBER);
  const source: MemoryExtractionSource = {
    mode: { personalExtraction: false, sourceKind: "circle_conversation", privateSource: true },
    currentDate,
    workspace: { name: organization.name || UNNAMED_WORKSPACE, profile: null },
    people: Array.map(
      handled,
      ({ handle, member }): MemoryPersonSource => ({
        handle,
        name: profileName(member.user) || UNNAMED_MEMBER,
        isOwner: false,
      }),
    ),
    peopleProfiles: [],
    members: directory.members,
    circles: [
      {
        handle: PAIR_CIRCLE_HANDLE,
        name: `Direct conversation between ${Array.join(names, " and ")}`,
        isPrimary: true,
        profile: null,
      },
    ],
    repositories: [],
    existingMemories,
    priorMessages: [],
    newMessages: Array.map(
      capped.entries,
      (entry, index): MemoryNewMessageSource => ({
        handle: `s${index + 1}`,
        from: Option.getOrNull(HashMap.get(handleByMemberId, entry.authorMemberId)),
        role: "person",
        observedOn: entry.observedOn,
        context: false,
        evidenceFor: null,
        repositoryHandle: null,
        text: entry.text,
        servingRequestOf: null,
      }),
    ),
    identities: {
      organizationId: pair.organizationId,
      members: [
        ...Array.map(handled, ({ handle, member }) => ({ handle, memberId: member.id })),
        ...directory.memberIdentities,
      ],
      circleIds: [{ handle: PAIR_CIRCLE_HANDLE, teamId: pairPlaceholderTeamId(pair) }],
      repositoryIds: [],
      memoryIds,
      messageIds: Array.map(capped.entries, (entry, index) => ({
        handle: `s${index + 1}`,
        kind: "directMessage" as const,
        authorMemberId: entry.authorMemberId,
        memberChatMessageId: entry.messageId,
      })),
    },
  };

  return {
    source,
    truncated: capped.truncated,
    messageIds: Array.map(capped.entries, ({ messageId }) => messageId),
  };
});
