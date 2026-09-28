import type {
  MemoryCircleSource,
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPersonSource,
  MemoryScope,
} from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import { AgentMemory, scopeKey, scrubSecretShapes } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  appUrl,
  neutralizeSystemMetadataSentinel,
  profileName,
  redactSecrets,
} from "@reintersect/effect/utils";
import { Array, Duration, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { withCircleBookmarks } from "#memory/circleBookmarkSource";
import { existingMemorySources, memoryDedupFacts } from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { observedOnFor } from "#memory/observedOn";
import { profileFor, UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { clip } from "#memory/transcript";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { loadTeamBookmarks } from "#services/circleBookmarks";
import { SLACK_MEMORY_MESSAGE_MAX_CHARS } from "#slackImport/constants";

const DAY_MS = Duration.toMillis(Duration.days(1));

export const slackHumanMessageWhere = (importId: string) =>
  ({
    importId,
    promotedAt: null,
    outsideWindow: false,
    plainText: { not: "" },
    author: { is: { isBot: false } },
  }) satisfies Prisma.SlackArchiveMessageWhereInput;

export const slackMemoryDay = (date: Date) => date.toISOString().slice(0, 10);

export const slackWindowRef = ({ day, slackChannelId }: SlackMemoryWindow) =>
  `slack:${slackChannelId}:${day}`;

export const slackThreadKey = (slackChannelId: string, threadTs: string) =>
  `${slackChannelId}:${threadTs}`;

export const promotedSlackThreads = Effect.fn("memory.slackArchive.promotedThreads")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const parents = yield* db.slackArchiveMessage.findMany({
    where: { importId, kind: "threadParent", postId: { not: null } },
    select: { slackChannelId: true, ts: true },
  });

  return HashSet.fromIterable(
    Array.map(parents, ({ slackChannelId, ts }) => slackThreadKey(slackChannelId, ts)),
  );
});

export interface SlackMemoryWindow {
  readonly day: string;
  readonly slackChannelId: string;
  readonly teamId: string;
}

export interface SlackArchiveMemorySourceOptions {
  readonly currentDate: string;
  readonly importId: string;
  readonly organizationId: string;
  readonly window: SlackMemoryWindow;
}

const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

export const buildSlackArchiveMemorySource = Effect.fn("memory.slackArchiveSource")(function* ({
  currentDate,
  importId,
  organizationId,
  window,
}: SlackArchiveMemorySourceOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const dayStart = new Date(`${window.day}T00:00:00.000Z`);
  const promoted = yield* promotedSlackThreads(importId);
  const rows = yield* db.slackArchiveMessage.findMany({
    where: {
      ...slackHumanMessageWhere(importId),
      teamId: window.teamId,
      slackChannelId: window.slackChannelId,
      createdAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      threadTs: true,
      plainText: true,
      createdAt: true,
      author: { select: { displayName: true, realName: true, tz: true, matchedMemberId: true } },
    },
  });
  const messages = Array.filter(
    rows,
    ({ threadTs }) =>
      threadTs === null || !HashSet.has(promoted, slackThreadKey(window.slackChannelId, threadTs)),
  );
  const memberIds = pipe(
    messages,
    Array.filterMap(({ author }) => Option.fromNullable(author?.matchedMemberId)),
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
  const entries = Array.filterMap(messages, (message) => {
    const member = pipe(
      Option.fromNullable(message.author?.matchedMemberId),
      Option.flatMap((id) => HashMap.get(memberById, id)),
    );
    const name = message.author?.realName || message.author?.displayName || UNNAMED_MEMBER;
    const timeZone = pipe(
      Option.flatMap(member, (row) => Option.fromNullable(row.timeZone)),
      Option.orElse(() => Option.fromNullable(message.author?.tz)),
      Option.getOrUndefined,
    );

    return pipe(
      safeText(clip(message.plainText, SLACK_MEMORY_MESSAGE_MAX_CHARS)),
      Option.liftPredicate((text) => text.length > 0),
      Option.map((text) => ({
        authorMemberId: Option.getOrNull(Option.map(member, ({ id }) => id)),
        messageId: message.id,
        observedOn: observedOnFor(message.createdAt, timeZone),
        text: Option.isSome(member) ? text : `Author: ${name}\n\n${text}`,
      })),
    );
  });
  const capped = capMemoryWindow({ budgetChars: MEMORY_WINDOW_MAX_CHARS, entries });
  const team = yield* db.team.findUniqueOrThrow({
    where: { id: window.teamId },
    select: { name: true, slug: true, org: { select: { name: true } } },
  });
  const circleScope: MemoryScope = { kind: "circle", organizationId, teamId: window.teamId };
  const readScopes: ReadonlyArray<MemoryScope> = [
    circleScope,
    { kind: "workspace", organizationId },
  ];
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
    circleHandles: HashMap.make([window.teamId, "c1"]),
    memberHandles: handleByMemberId,
    repositoryHandles: HashMap.empty(),
  });
  const bookmarks = yield* loadTeamBookmarks([window.teamId]);
  const circles: ReadonlyArray<MemoryCircleSource> = [
    withCircleBookmarks(
      {
        handle: "c1",
        name: team.name,
        isPrimary: true,
        profile: profileFor(profiles, circleScope),
      },
      bookmarks.get(window.teamId) ?? [],
    ),
  ];
  const handleOf = (memberId: string | null) =>
    Option.getOrNull(
      Option.flatMap(Option.fromNullable(memberId), (id) => HashMap.get(handleByMemberId, id)),
    );
  const externalUrl = new URL(`/circles/${team.slug}/slack`, appUrl).toString();
  const source: MemoryExtractionSource = {
    mode: { personalExtraction: false, sourceKind: "circle_conversation" },
    currentDate,
    workspace: {
      name: team.org.name || UNNAMED_WORKSPACE,
      profile: profileFor(profiles, { kind: "workspace", organizationId }),
    },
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
      circleIds: [{ handle: "c1", teamId: window.teamId }],
      repositoryIds: [],
      memoryIds,
      messageIds: capped.entries.map(
        (entry, index): MemoryMessageIdentity => ({
          handle: `s${index + 1}`,
          kind: "connector",
          authorMemberId: entry.authorMemberId,
          externalRef: slackWindowRef(window),
          eventId: entry.messageId,
          externalUrl,
        }),
      ),
    },
  };

  return { source, truncated: capped.truncated, windowChars: capped.chars };
});
