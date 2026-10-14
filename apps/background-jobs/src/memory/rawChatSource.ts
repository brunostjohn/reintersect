import type {
  MemoryCircleSource,
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPersonSource,
  MemoryScope,
} from "@reintersect/agent-memory";
import { AgentMemory, scopeKey, scrubSecretShapes } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  neutralizeSystemMetadataSentinel,
  profileName,
  redactSecrets,
} from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { withCircleBookmarks } from "#memory/circleBookmarkSource";
import { existingMemorySources, memoryDedupFacts } from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { observedOnFor } from "#memory/observedOn";
import { profileFor, UNNAMED_MEMBER } from "#memory/scopes";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { loadTeamBookmarks } from "#services/circleBookmarks";

export const safeChatText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

export interface RawChatMessage {
  readonly id: string;
  readonly authorName: string;
  readonly authorTimeZone: string | null;
  readonly createdAt: Date;
  readonly matchedMemberId: string | null;
  readonly text: string;
}

export interface RawChatIdentityOptions {
  readonly handle: string;
  readonly messageId: string;
  readonly authorMemberId: string | null;
}

export interface RawChatCircle {
  readonly teamId: string;
  readonly name: string;
  readonly workspaceName: string;
}

export interface BuildRawChatMemorySourceOptions {
  readonly circle: RawChatCircle;
  readonly currentDate: string;
  readonly organizationId: string;
  readonly privateSource: boolean;
  readonly circleScopeOnly: boolean;
  readonly messages: ReadonlyArray<RawChatMessage>;
  readonly identityFor: (options: RawChatIdentityOptions) => MemoryMessageIdentity;
}

export const buildRawChatMemorySource = Effect.fn("memory.rawChatSource")(function* ({
  circle,
  currentDate,
  organizationId,
  privateSource,
  circleScopeOnly,
  messages,
  identityFor,
}: BuildRawChatMemorySourceOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const memberIds = pipe(
    messages,
    Array.filterMap(({ matchedMemberId }) => Option.fromNullable(matchedMemberId)),
    Array.dedupe,
  );
  const memberRows = yield* db.member.findMany({
    where: { id: { in: memberIds }, organizationId, deactivated: false },
    select: { id: true, timeZone: true, user: { select: { firstName: true, lastName: true } } },
  });
  const memberById = HashMap.fromIterable(memberRows.map((row) => [row.id, row] as const));
  const activeMembers = pipe(
    memberIds,
    Array.filterMap((memberId) => HashMap.get(memberById, memberId)),
  );
  const handled = Array.map(activeMembers, (member, index) => ({
    handle: `m${index + 1}`,
    member,
  }));
  const handleByMemberId = HashMap.fromIterable(
    Array.map(handled, ({ handle, member }) => [member.id, handle] as const),
  );
  const directory = yield* buildMemoryMemberDirectory({
    excludedMemberIds: Array.map(activeMembers, ({ id }) => id),
    handleOffset: activeMembers.length,
    organizationId,
  });
  const entries = Array.map(messages, (message) => {
    const member = pipe(
      Option.fromNullable(message.matchedMemberId),
      Option.flatMap((id) => HashMap.get(memberById, id)),
    );
    const timeZone = pipe(
      Option.flatMap(member, (row) => Option.fromNullable(row.timeZone)),
      Option.orElse(() => Option.fromNullable(message.authorTimeZone)),
      Option.getOrUndefined,
    );

    return {
      authorMemberId: Option.getOrNull(Option.map(member, ({ id }) => id)),
      messageId: message.id,
      observedOn: observedOnFor(message.createdAt, timeZone),
      text: Option.isSome(member)
        ? message.text
        : `Author: ${message.authorName}\n\n${message.text}`,
    };
  });
  const capped = capMemoryWindow({ budgetChars: MEMORY_WINDOW_MAX_CHARS, entries });
  const circleScope: MemoryScope = { kind: "circle", organizationId, teamId: circle.teamId };
  const workspaceScope: MemoryScope = { kind: "workspace", organizationId };
  const readScopes: ReadonlyArray<MemoryScope> = circleScopeOnly
    ? [circleScope]
    : [circleScope, workspaceScope];
  const scopeProfiles = yield* agentMemory.profile.get({ scopes: readScopes });
  const profiles = HashMap.fromIterable(
    scopeProfiles.map((profile) => [scopeKey(profile.scope), profile.summary] as const),
  );
  const groups = yield* agentMemory.findDedupCandidates({
    facts: memoryDedupFacts(
      capped.entries.map(({ text }) => ({ context: false, role: "person" as const, text })),
      readScopes,
    ),
    organizationId,
  });
  const { existingMemories, memoryIds } = existingMemorySources(groups, {
    circleHandles: HashMap.make([circle.teamId, "c1"]),
    memberHandles: handleByMemberId,
    repositoryHandles: HashMap.empty(),
  });
  const bookmarks = yield* loadTeamBookmarks([circle.teamId]);
  const circles: ReadonlyArray<MemoryCircleSource> = [
    withCircleBookmarks(
      {
        handle: "c1",
        name: circle.name,
        isPrimary: true,
        profile: profileFor(profiles, circleScope),
      },
      circleScopeOnly ? [] : (bookmarks.get(circle.teamId) ?? []),
    ),
  ];
  const handleOf = (memberId: string | null) =>
    Option.getOrNull(
      Option.flatMap(Option.fromNullable(memberId), (id) => HashMap.get(handleByMemberId, id)),
    );
  const source: MemoryExtractionSource = {
    mode: { personalExtraction: false, sourceKind: "circle_conversation", privateSource },
    currentDate,
    workspace: { name: circle.workspaceName, profile: profileFor(profiles, workspaceScope) },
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
    circles,
    repositories: [],
    existingMemories,
    priorMessages: [],
    newMessages: capped.entries.map(
      (entry, index): MemoryNewMessageSource => ({
        handle: `s${index + 1}`,
        from: handleOf(entry.authorMemberId),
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
      organizationId,
      members: [
        ...Array.map(handled, ({ handle, member }) => ({ handle, memberId: member.id })),
        ...directory.memberIdentities,
      ],
      circleIds: [{ handle: "c1", teamId: circle.teamId }],
      repositoryIds: [],
      memoryIds,
      messageIds: capped.entries.map((entry, index) =>
        identityFor({
          handle: `s${index + 1}`,
          messageId: entry.messageId,
          authorMemberId: entry.authorMemberId,
        }),
      ),
    },
  };

  return {
    source,
    truncated: capped.truncated,
    windowChars: capped.chars,
    messageIds: Array.map(capped.entries, ({ messageId }) => messageId),
  };
});
