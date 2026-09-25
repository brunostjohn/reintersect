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
import type { MemoryAttachment } from "#memory/sourceAttachments";
import { AgentMemory, scopeKey, scrubSecretShapes } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  neutralizeSystemMetadataSentinel,
  profileName,
  redactSecrets,
} from "@reintersect/effect/utils";
import { convertToMarkdown } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { withCustomEmojiLegend } from "#memory/customEmojiSource";
import {
  existingMemorySources,
  memoryDedupFacts,
  subjectRoleFactCandidates,
} from "#memory/existingMemories";
import { buildMemoryMemberDirectory } from "#memory/memberDirectory";
import { observedOnFor, timeZoneLookup } from "#memory/observedOn";
import { loadPostMemoryReactions, memoryReactionFields } from "#memory/postReactions";
import { profileFor, UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import {
  attachmentsFor,
  loadPostAttachments,
  withAttachmentBlock,
} from "#memory/sourceAttachments";
import { clip, PRIOR_MESSAGE_MAX_CHARS } from "#memory/transcript";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS, memoryWindowHash } from "#memory/watermark";

const POST_WINDOW_MAX_EVENTS = 150;
const POST_ROOT_SORT_PATH = "";

export const POST_SELECT = {
  id: true,
  authorId: true,
  content: true,
  createdAt: true,
  teamId: true,
  title: true,
  author: { select: { userId: true } },
  team: { select: { name: true, orgId: true, org: { select: { name: true } } } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type MemoryPost = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof POST_SELECT }>;

const REPLY_EVENT_SELECT = {
  id: true,
  sortPath: true,
  reply: { select: { id: true, authorId: true, content: true, createdAt: true } },
} satisfies Prisma.TeamMessageBoardPostEventSelect;

type PostReplyEvent = Prisma.TeamMessageBoardPostEventGetPayload<{
  select: typeof REPLY_EVENT_SELECT;
}>;

type PostEntryIdentity =
  | { readonly kind: "post"; readonly postId: string; readonly authorMemberId: string | null }
  | {
      readonly kind: "reply";
      readonly postId: string;
      readonly replyId: string;
      readonly authorMemberId: string | null;
    };

interface PostMemoryEntry {
  readonly authorMemberId: string;
  readonly eventId: string;
  readonly identity: PostEntryIdentity;
  readonly observedOn: string;
  readonly sortPath: string;
  readonly text: string;
}

const safeText = (text: string) =>
  neutralizeSystemMetadataSentinel(scrubSecretShapes(redactSecrets(text, []))).trim();

interface PostWindowStart {
  readonly after: string | null;
  readonly includePost: boolean;
}

interface PostDriftOptions {
  readonly lastExtractedAt: Date;
  readonly lastExtractedSortPath: string;
  readonly postId: string;
}

const rewindForDrift = Effect.fn("memory.postSource.drift")(function* ({
  lastExtractedAt,
  lastExtractedSortPath,
  postId,
}: PostDriftOptions) {
  const db = yield* PrismaService;

  const editedPost = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: postId, updatedAt: { gt: lastExtractedAt } },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(editedPost)) {
    yield* Effect.logInfo("Rewound the post memory cursor after an edited post", { postId });

    return { after: POST_ROOT_SORT_PATH, includePost: true } satisfies PostWindowStart;
  }

  const drifted = yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: {
        rootPostId: postId,
        kind: "reply",
        sortPath: { lte: lastExtractedSortPath },
        reply: { updatedAt: { gt: lastExtractedAt } },
      },
      orderBy: [{ sortPath: "asc" }, { id: "asc" }],
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(drifted))
    return { after: lastExtractedSortPath, includePost: false } satisfies PostWindowStart;

  yield* Effect.logInfo("Rewound the post memory cursor after an edited reply", {
    postId,
    sortPath: drifted.value.sortPath,
  });

  const predecessor = yield* db.teamMessageBoardPostEvent
    .findFirst({
      where: { rootPostId: postId, kind: "reply", sortPath: { lt: drifted.value.sortPath } },
      orderBy: [{ sortPath: "desc" }, { id: "desc" }],
      select: { sortPath: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return {
    after: Option.match(predecessor, {
      onNone: () => POST_ROOT_SORT_PATH,
      onSome: ({ sortPath }) => sortPath,
    }),
    includePost: false,
  } satisfies PostWindowStart;
});

export const loadPostMemoryWindow = Effect.fn("memory.postSource.window")(function* (
  postId: string,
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
        : rewindForDrift({ lastExtractedAt, lastExtractedSortPath, postId }),
  });
  const events = yield* db.teamMessageBoardPostEvent.findMany({
    where: {
      rootPostId: postId,
      kind: "reply",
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

interface PostEntryOptions {
  readonly attachments: ReadonlyArray<MemoryAttachment>;
  readonly post: MemoryPost;
}

interface ReplyEntryOptions {
  readonly attachments: ReadonlyArray<MemoryAttachment>;
  readonly event: PostReplyEvent;
  readonly postId: string;
}

const postEntry = Effect.fn("memory.postSource.postEntry")(function* ({
  attachments,
  post,
}: PostEntryOptions) {
  const title = yield* convertToMarkdown("title", post.title);
  const body = yield* convertToMarkdown("posts", post.content);
  const text = safeText(withAttachmentBlock(`${title}\n\n${body}`, attachments));

  return pipe(
    text,
    Option.liftPredicate((value) => value.length > 0),
    Option.map(
      (value): PostMemoryEntry => ({
        authorMemberId: post.authorId,
        eventId: post.id,
        identity: { kind: "post", postId: post.id, authorMemberId: post.authorId },
        observedOn: post.createdAt.toISOString(),
        sortPath: POST_ROOT_SORT_PATH,
        text: value,
      }),
    ),
  );
});

const replyEntry = Effect.fn("memory.postSource.replyEntry")(function* (
  options: ReplyEntryOptions,
) {
  const { reply } = options.event;

  if (reply === null) return Option.none<PostMemoryEntry>();

  const body = yield* convertToMarkdown("comments", reply.content);

  return pipe(
    safeText(withAttachmentBlock(body, options.attachments)),
    Option.liftPredicate((value) => value.length > 0),
    Option.map(
      (value): PostMemoryEntry => ({
        authorMemberId: reply.authorId,
        eventId: options.event.id,
        identity: {
          kind: "reply",
          postId: options.postId,
          replyId: reply.id,
          authorMemberId: reply.authorId,
        },
        observedOn: reply.createdAt.toISOString(),
        sortPath: options.event.sortPath,
        text: value,
      }),
    ),
  );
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
  const attachments = yield* loadPostAttachments({
    contents: [
      ...(includePost
        ? [
            {
              content: post.content,
              key: post.id,
              location: "Post" as const,
              locationId: post.id,
            },
          ]
        : []),
      ...Array.filterMap(events, (event) =>
        Option.map(Option.fromNullable(event.reply), (reply) => ({
          content: reply.content,
          key: event.id,
          location: "Comment" as const,
          locationId: reply.id,
        })),
      ),
    ],
    organizationId,
  });
  const root = yield* postEntry({ attachments: attachmentsFor(attachments, post.id), post });
  const replies = yield* Effect.forEach(events, (event) =>
    replyEntry({
      attachments: attachmentsFor(attachments, event.id),
      event,
      postId: post.id,
    }),
  ).pipe(Effect.map(Array.getSomes));
  const window = capMemoryWindow({
    budgetChars: MEMORY_WINDOW_MAX_CHARS,
    entries: [...(includePost ? Array.getSomes([root]) : []), ...replies],
  });
  const authorIds = Array.dedupe([
    post.authorId,
    ...window.entries.map(({ authorMemberId }) => authorMemberId),
  ]);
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
  const replyRows = Array.filterMap(events, ({ reply }) => Option.fromNullable(reply));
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
  const readScopes: ReadonlyArray<MemoryScope> = [
    circleScope,
    { kind: "workspace", organizationId },
  ];
  const scopes: ReadonlyArray<MemoryScope> = [...readScopes, ...memberScopes];
  const scopeProfiles = yield* agentMemory.profile.get({ scopes: readScopes });
  const profiles = HashMap.fromIterable(
    scopeProfiles.map((profile) => [scopeKey(profile.scope), profile.summary] as const),
  );
  const [groups, subjectRoleFacts] = yield* Effect.all(
    [
      agentMemory.findDedupCandidates({
        facts: memoryDedupFacts(
          entries.map(({ text }) => ({ context: false, role: "person" as const, text })),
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
  const handleOf = (memberId: string) => Option.getOrNull(HashMap.get(handleByMemberId, memberId));
  const circles: ReadonlyArray<MemoryCircleSource> = [
    {
      handle: "c1",
      name: post.team.name,
      isPrimary: true,
      profile: profileFor(profiles, circleScope),
    },
  ];
  const windowSource: MemoryExtractionSource = {
    mode: { personalExtraction: false, sourceKind: "circle_conversation" },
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
        isOwner: member.id === post.authorId,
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
              role: "person",
              observedOn: entry.observedOn,
              text: clip(entry.text, PRIOR_MESSAGE_MAX_CHARS),
            }),
          ),
        ]),
    newMessages: entries.map(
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
      circleIds: [{ handle: "c1", teamId: post.teamId }],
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
        : Option.map(Array.last(events), ({ id, sortPath }) => ({ eventId: id, sortPath })),
      Option.getOrElse(() => ({ eventId: post.id, sortPath: POST_ROOT_SORT_PATH })),
    ),
    scopes,
    source,
    truncated: window.truncated,
    windowChars: window.chars,
  };
});
