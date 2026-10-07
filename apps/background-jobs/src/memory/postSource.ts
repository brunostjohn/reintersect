import type {
  MemoryCircleSource,
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPersonProfileSource,
  MemoryPersonSource,
  MemoryPriorMessageSource,
  MemoryScope,
} from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { PostReplyEvent } from "#memory/postEntries";
import type { PostWindowStart } from "#memory/postWindow";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { ACTOR_IDENTITY_SELECT, PrismaService } from "@reintersect/database";
import { profileName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { promotedFromPrivateSource } from "#memory/archivePrivacy";
import { withCircleBookmarks } from "#memory/circleBookmarkSource";
import { withCustomEmojiLegend } from "#memory/customEmojiSource";
import {
  existingMemorySources,
  memoryDedupFacts,
  subjectRoleFactCandidates,
} from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { memoryOwner } from "#memory/memoryOwner";
import { observedOnFor, timeZoneLookup } from "#memory/observedOn";
import {
  entryAuthor,
  POST_ROOT_SORT_PATH,
  postEntry,
  REPLY_EVENT_SELECT,
  replyEntry,
} from "#memory/postEntries";
import {
  firstPostMemoryRun,
  loadPostFirewall,
  postEntryLinks,
  postRunEnd,
  postRunReadScopes,
} from "#memory/postFirewall";
import { loadPostMemoryReactions, memoryReactionFields } from "#memory/postReactions";
import { rewindForDrift } from "#memory/postWindow";
import { profileFor, UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { attachmentPending, attachmentsFor, loadPostAttachments } from "#memory/sourceAttachments";
import { loadPostLinks } from "#memory/sourceLinks";
import { clip, PRIOR_MESSAGE_MAX_CHARS } from "#memory/transcript";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS, memoryWindowHash } from "#memory/watermark";
import { loadTeamBookmarks } from "#services/circleBookmarks";

const POST_WINDOW_MAX_EVENTS = 150;

export const POST_SELECT = {
  id: true,
  authorId: true,
  content: true,
  createdAt: true,
  teamId: true,
  title: true,
  appStreamId: true,
  promotedAt: true,
  engagedAt: true,
  author: { select: ACTOR_IDENTITY_SELECT },
  promotedByMember: { select: { id: true, userId: true } },
  appStream: { select: { createdByMember: { select: { id: true, userId: true } } } },
  team: { select: { name: true, orgId: true, org: { select: { name: true } } } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type MemoryPost = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof POST_SELECT }>;

export const loadPostMemoryWindow = Effect.fn("memory.postSource.window")(function* (
  postId: string,
  cutoff?: Date,
) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const cursor = yield* agentMemory.cursors.forPost(postId);
  const expectedSortPath = Option.getOrNull(
    Option.flatMap(cursor, ({ lastExtractedSortPath }) =>
      Option.fromNullable(lastExtractedSortPath),
    ),
  );
  const start = yield* Option.match(cursor, {
    onNone: () => Effect.succeed({ after: null, includePost: true } satisfies PostWindowStart),
    onSome: ({ lastExtractedAt, lastExtractedSortPath }) =>
      lastExtractedSortPath === null || lastExtractedAt === null
        ? Effect.succeed({
            after: lastExtractedSortPath,
            includePost: false,
          } satisfies PostWindowStart)
        : rewindForDrift({ cutoff, lastExtractedAt, lastExtractedSortPath, postId }),
  });
  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: {
      rootPostId: postId,
      kind: "reply",
      ...(cutoff === undefined ? {} : { reply: { createdAt: { lte: cutoff } } }),
      ...(start.after === null ? {} : { sortPath: { gt: start.after } }),
    },
    orderBy: [{ sortPath: "asc" }, { id: "asc" }],
    take: POST_WINDOW_MAX_EVENTS,
    select: REPLY_EVENT_SELECT,
  });
  const windowHash = memoryWindowHash(
    start.includePost ? [{ id: postId }, ...events] : events.map(({ id }) => ({ id })),
  );
  const rewound = start.after !== expectedSortPath;

  return {
    events,
    expectedSortPath,
    includePost: start.includePost,
    unchanged:
      !rewound &&
      Option.match(cursor, {
        onNone: () => false,
        onSome: ({ lastWindowHash }) => lastWindowHash === windowHash,
      }),
    windowHash,
  };
});

export interface PostMemorySourceOptions {
  readonly currentDate: string;
  readonly events: ReadonlyArray<PostReplyEvent>;
  readonly includePost: boolean;
  readonly post: MemoryPost;
}

export const buildPostMemorySource = Effect.fn("memory.postSource")(function* ({
  currentDate,
  events,
  includePost,
  post,
}: PostMemorySourceOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;

  const organizationId = post.team.orgId;
  const sourceEvents = Array.filter(events, ({ reply }) => reply?.author.kind !== "agent");
  const newContents = [
    ...(includePost
      ? [{ content: post.content, key: post.id, location: "Post" as const, locationId: post.id }]
      : []),
    ...Array.filterMap(sourceEvents, (event) =>
      Option.map(Option.fromNullable(event.reply), (reply) => ({
        content: reply.content,
        key: event.id,
        location: "Comment" as const,
        locationId: reply.id,
      })),
    ),
  ];
  const [attachments, links, firewall, privateSource] = yield* Effect.all(
    [
      loadPostAttachments({ contents: newContents, organizationId }),
      loadPostLinks({ contents: newContents, organizationId, postId: post.id }),
      loadPostFirewall(post, events),
      promotedFromPrivateSource(post.id),
    ],
    { concurrency: 4 },
  );
  const root = yield* postEntry({
    attachments: attachmentsFor(attachments, post.id),
    links: postEntryLinks({ firewall, key: post.id, links }),
    post,
  });
  const replies = yield* Effect.forEach(sourceEvents, (event) =>
    replyEntry({
      attachments: attachmentsFor(attachments, event.id),
      event,
      links: postEntryLinks({ firewall, key: event.id, links }),
      postId: post.id,
    }),
  ).pipe(Effect.map(Array.getSomes));
  const run = firstPostMemoryRun(
    [...(includePost ? Array.getSomes([root]) : []), ...replies],
    firewall,
  );
  const window = capMemoryWindow({ budgetChars: MEMORY_WINDOW_MAX_CHARS, entries: run.entries });

  yield* Effect.annotateCurrentSpan({
    "memory.post.run": run.run,
    "memory.post.run_entries": run.entries.length,
  });

  const ownerMemberId = Option.getOrNull(Option.map(memoryOwner(post), ({ memberId }) => memberId));
  const authorIds = pipe(
    [
      entryAuthor(post.author, post.authorId).authorMemberId,
      ...window.entries.map(({ authorMemberId }) => authorMemberId),
    ],
    Array.filterMap(Option.fromNullable),
    Array.dedupe,
  );
  const memberRows = yield* db.member.findMany({
    where: { id: { in: authorIds }, organizationId, deactivated: false },
    select: { id: true, timeZone: true, user: { select: { firstName: true, lastName: true } } },
  });
  const timeZoneFor = timeZoneLookup(
    HashMap.fromIterable(
      Array.filterMap(memberRows, ({ id, timeZone }) =>
        Option.map(Option.fromNullable(timeZone), (zone) => [id, zone] as const),
      ),
    ),
    undefined,
  );
  const entries = window.entries.map((entry) => ({
    ...entry,
    observedOn: observedOnFor(new Date(entry.observedOn), timeZoneFor(entry.authorMemberId)),
  }));
  const memberById = HashMap.fromIterable(memberRows.map((row) => [row.id, row] as const));
  const activeMembers = pipe(
    authorIds,
    Array.filterMap((memberId) => HashMap.get(memberById, memberId)),
  );
  const memberHandles = Array.makeBy(activeMembers.length, (index) => `m${index + 1}`);
  const directory = yield* buildMemoryMemberDirectory({
    excludedMemberIds: Array.map(activeMembers, ({ id }) => id),
    handleOffset: activeMembers.length,
    organizationId,
  });
  const handleByMemberId = HashMap.fromIterable(
    Array.zipWith(memberHandles, activeMembers, (handle, member) => [member.id, handle] as const),
  );
  const replyRows = Array.filterMap(sourceEvents, ({ reply }) => Option.fromNullable(reply));
  const reactions = yield* loadPostMemoryReactions({
    handleByMemberId,
    memberIdentities: directory.memberIdentities,
    organizationId,
    postId: post.id,
    replyIds: Array.map(replyRows, ({ id }) => id),
  });
  const circleScope: MemoryScope = { kind: "circle", organizationId, teamId: post.teamId };
  const memberScopes = activeMembers.map(
    ({ id }): MemoryScope => ({ kind: "member", organizationId, memberId: id }),
  );
  const readScopes = postRunReadScopes({ organizationId, run: run.run, teamId: post.teamId });
  const circleOffered = run.run !== "local";
  const scopes: ReadonlyArray<MemoryScope> = [...readScopes, ...memberScopes];
  const scopeProfiles = yield* agentMemory.profile.get({ scopes: readScopes });
  const profiles = HashMap.fromIterable(
    scopeProfiles.map((profile) => [scopeKey(profile.scope), profile.summary] as const),
  );
  const [groups, subjectRoleFacts] = yield* Effect.all(
    [
      agentMemory.findDedupCandidates({
        facts: memoryDedupFacts(
          entries.map(({ role, text }) => ({ context: false, role, text })),
          readScopes,
        ),
        organizationId,
      }),
      subjectRoleFactCandidates({
        memberIds: Array.map(activeMembers, ({ id }) => id),
        organizationId,
        scopes: readScopes,
      }),
    ],
    { concurrency: 2 },
  );
  const { existingMemories, memoryIds } = existingMemorySources(
    groups,
    {
      circleHandles: HashMap.make([post.teamId, "c1"]),
      memberHandles: handleByMemberId,
      repositoryHandles: HashMap.empty(),
    },
    subjectRoleFacts,
  );
  const handleOf = (memberId: string | null) =>
    pipe(
      Option.fromNullable(memberId),
      Option.flatMap((id) => HashMap.get(handleByMemberId, id)),
      Option.getOrNull,
    );
  const bookmarks = yield* loadTeamBookmarks(run.run === "open" ? [post.teamId] : []);
  const circles: ReadonlyArray<MemoryCircleSource> = circleOffered
    ? [
        withCircleBookmarks(
          {
            handle: "c1",
            name: post.team.name,
            isPrimary: true,
            profile: profileFor(profiles, circleScope),
          },
          bookmarks.get(post.teamId) ?? [],
        ),
      ]
    : [];
  const windowSource: MemoryExtractionSource = {
    mode: { personalExtraction: false, sourceKind: "circle_conversation", privateSource },
    currentDate,
    workspace: {
      name: post.team.org.name || UNNAMED_WORKSPACE,
      profile: profileFor(profiles, { kind: "workspace", organizationId }),
    },
    people: Array.zipWith(
      memberHandles,
      activeMembers,
      (handle, member): MemoryPersonSource => ({
        handle,
        name: profileName(member.user) || UNNAMED_MEMBER,
        isOwner: member.id === ownerMemberId,
      }),
    ),
    peopleProfiles: pipe(
      Array.zipWith(memberHandles, memberScopes, (handle, scope) => ({
        handle,
        profile: profileFor(profiles, scope),
      })),
      Array.filterMap(({ handle, profile }) =>
        profile === null
          ? Option.none()
          : Option.some({ handle, profile } as MemoryPersonProfileSource),
      ),
    ),
    members: directory.members,
    circles,
    repositories: [],
    existingMemories,
    priorMessages: includePost
      ? []
      : Array.getSomes([
          Option.map(
            root,
            (entry): MemoryPriorMessageSource => ({
              handle: "p1",
              from: handleOf(entry.authorMemberId),
              role: entry.role,
              observedOn: entry.observedOn,
              text: clip(entry.text, PRIOR_MESSAGE_MAX_CHARS),
            }),
          ),
        ]),
    newMessages: entries.map(
      (entry, index): MemoryNewMessageSource => ({
        handle: `s${index + 1}`,
        from: handleOf(entry.authorMemberId),
        role: entry.role,
        observedOn: entry.observedOn,
        context: false,
        evidenceFor: null,
        repositoryHandle: null,
        text: entry.text,
        servingRequestOf: null,
        ...memoryReactionFields({
          messageId: entry.identity.kind === "reply" ? entry.identity.replyId : post.id,
          reactions,
        }),
      }),
    ),
    identities: {
      organizationId,
      members: [
        ...Array.zipWith(memberHandles, activeMembers, (handle, member) => ({
          handle,
          memberId: member.id,
        })),
        ...directory.memberIdentities,
      ],
      circleIds: circleOffered ? [{ handle: "c1", teamId: post.teamId }] : [],
      repositoryIds: [],
      memoryIds,
      messageIds: entries.map(
        (entry, index): MemoryMessageIdentity => ({ handle: `s${index + 1}`, ...entry.identity }),
      ),
    },
  };
  const source = yield* withCustomEmojiLegend(windowSource, {
    documents: [post.title, post.content, ...Array.map(replyRows, ({ content }) => content)],
    organizationId,
    refs: reactions.customEmojiRefs,
  });

  return {
    advanceTo: pipe(
      window.truncated
        ? Option.map(Array.last(entries), ({ eventId, sortPath }) => ({ eventId, sortPath }))
        : Option.map(postRunEnd(events, run.next), ({ id, sortPath }) => ({
            eventId: id,
            sortPath,
          })),
      Option.getOrElse(() => ({ eventId: post.id, sortPath: POST_ROOT_SORT_PATH })),
    ),
    attachmentsPending: Array.some(Array.fromIterable(HashMap.values(attachments)), (items) =>
      Array.some(items, attachmentPending),
    ),
    scopes,
    source,
    truncated: window.truncated,
    windowChars: window.chars,
  };
});
