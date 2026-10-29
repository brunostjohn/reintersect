import type {
  MemoryExtractionSource,
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPersonProfileSource,
  MemoryPersonSource,
  MemoryPriorMessageSource,
} from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { PostReplyEvent } from "#memory/postEntries";
import { ACTOR_IDENTITY_SELECT } from "@reintersect/database";
import { profileName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import { privatePostSource } from "#memory/archivePrivacy";
import { withCustomEmojiLegend } from "#memory/customEmojiSource";
import { memoryOwner } from "#memory/memoryOwner";
import { observedOnFor } from "#memory/observedOn";
import { memoOutsidePersons } from "#memory/outsidePersons";
import { entryAuthor, POST_ROOT_SORT_PATH, postEntry, replyEntry } from "#memory/postEntries";
import {
  firstPostMemoryRun,
  loadPostFirewall,
  postEntryLinks,
  postRunEnd,
} from "#memory/postFirewall";
import { loadPostMemoryContext } from "#memory/postMemoryContext";
import { loadPostMemoryPeople } from "#memory/postMemoryPeople";
import { loadPostMemoryReactions, memoryReactionFields } from "#memory/postReactions";
import { profileFor, UNNAMED_MEMBER, UNNAMED_WORKSPACE } from "#memory/scopes";
import { attachmentPending, attachmentsFor, loadPostAttachments } from "#memory/sourceAttachments";
import { loadPostLinks } from "#memory/sourceLinks";
import { clip, PRIOR_MESSAGE_MAX_CHARS } from "#memory/transcript";
import { capMemoryWindow, MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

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
  team: { select: { name: true, orgId: true, visibility: true, org: { select: { name: true } } } },
} satisfies Prisma.TeamMessageBoardPostSelect;

export type MemoryPost = Prisma.TeamMessageBoardPostGetPayload<{ select: typeof POST_SELECT }>;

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
  const documents = Array.map(newContents, ({ content }) => content);
  const [attachments, links, firewall, privateSource, voiceMemos, outsidePersons] =
    yield* Effect.all(
      [
        loadPostAttachments({ contents: newContents, organizationId }),
        loadPostLinks({ contents: newContents, organizationId, postId: post.id }),
        loadPostFirewall(post, events),
        privatePostSource(post),
        documentVoiceMemoTexts({ organizationId, documents }),
        memoOutsidePersons({ organizationId, documents }),
      ],
      { concurrency: 6 },
    );
  const root = yield* postEntry({
    attachments: attachmentsFor(attachments, post.id),
    links: postEntryLinks({ firewall, key: post.id, links }),
    post,
    voiceMemos,
  });
  const replies = yield* Effect.forEach(sourceEvents, (event) =>
    replyEntry({
      attachments: attachmentsFor(attachments, event.id),
      event,
      links: postEntryLinks({ firewall, key: event.id, links }),
      postId: post.id,
      voiceMemos,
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
  const { activeMembers, directory, handleByMemberId, memberHandles, timeZoneFor } =
    yield* loadPostMemoryPeople({ organizationId, authorIds });
  const entries = window.entries.map((entry) => ({
    ...entry,
    observedOn: observedOnFor(new Date(entry.observedOn), timeZoneFor(entry.authorMemberId)),
  }));
  const replyRows = Array.filterMap(sourceEvents, ({ reply }) => Option.fromNullable(reply));
  const reactions = yield* loadPostMemoryReactions({
    handleByMemberId,
    memberIdentities: directory.memberIdentities,
    organizationId,
    postId: post.id,
    replyIds: Array.map(replyRows, ({ id }) => id),
  });
  const { circleOffered, circles, existingMemories, memberScopes, memoryIds, profiles, scopes } =
    yield* loadPostMemoryContext({
      organizationId,
      teamId: post.teamId,
      circleName: post.team.name,
      privateSource,
      run: run.run,
      memberIds: Array.map(activeMembers, ({ id }) => id),
      entries,
      handleByMemberId,
    });
  const handleOf = (memberId: string | null) =>
    pipe(
      Option.fromNullable(memberId),
      Option.flatMap((id) => HashMap.get(handleByMemberId, id)),
      Option.getOrNull,
    );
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
      ...(Array.isNonEmptyReadonlyArray(outsidePersons) ? { outsidePersons } : {}),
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
