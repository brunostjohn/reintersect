import type {
  MemoryCircleSource,
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPersonSource,
  MemoryScope,
} from "@reintersect/agent-memory";
import type { ChatImportProvider } from "#chatImport/types";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { appUrl, profileName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { loadSlackWindowMessages, type SlackMemoryWindow } from "#memory/chatArchiveWindow";
import { withCircleBookmarks } from "#memory/circleBookmarkSource";
import { existingMemorySources, memoryDedupFacts } from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { observedOnFor } from "#memory/observedOn";
import { profileFor, UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";
import { loadTeamBookmarks } from "#services/circleBookmarks";

export class SlackMemoryCircleRemovedError extends Schema.TaggedError<SlackMemoryCircleRemovedError>()(
  "SlackMemoryCircleRemovedError",
  {
    message: Schema.String,
    teamId: Schema.String,
  },
) {}

interface ChatWindowRefOptions {
  readonly provider: ChatImportProvider;
  readonly window: SlackMemoryWindow;
}

export const chatWindowRef = ({ provider, window }: ChatWindowRefOptions) =>
  `${provider}:${window.sourceChannelId}:${window.day}`;

export interface ChatArchiveMemorySourceOptions {
  readonly currentDate: string;
  readonly importId: string;
  readonly organizationId: string;
  readonly provider: ChatImportProvider;
  readonly window: SlackMemoryWindow;
}

export const buildChatArchiveMemorySource = Effect.fn("memory.chatArchiveSource")(function* ({
  currentDate,
  importId,
  organizationId,
  provider,
  window,
}: ChatArchiveMemorySourceOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const team = yield* db.team
    .findUnique({
      where: { id: window.teamId },
      select: { name: true, slug: true, org: { select: { name: true } } },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.fail(
              new SlackMemoryCircleRemovedError({
                message: "The circle this chat window was imported into no longer exists.",
                teamId: window.teamId,
              }),
            ),
          onSome: Effect.succeed,
        }),
      ),
    );
  const messages = yield* loadSlackWindowMessages({ importId, window });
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
  const externalUrl = new URL(`/circles/${team.slug}/${provider}`, appUrl).toString();
  const source: MemoryExtractionSource = {
    mode: {
      personalExtraction: false,
      sourceKind: "circle_conversation",
      privateSource: window.privateSource,
    },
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
          externalRef: chatWindowRef({ provider, window }),
          eventId: entry.messageId,
          externalUrl,
        }),
      ),
    },
  };

  return { source, truncated: capped.truncated, windowChars: capped.chars };
});
