import type { JSONContent } from "@tiptap/core";
import { type ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import {
  type DecisionContentSegment,
  DecisionConversationSchema,
  type DecisionObjectReference,
  decisionObjectReferenceKey,
  prepareDecisionConversation,
} from "@reintersect/decisions";
import { actorIdentity, userDisplayName } from "@reintersect/effect/utils";
import { getCustomEmojiAttrs } from "@reintersect/tiptap/isomorphic/contentHelpers";
import {
  type ProjectedSegment,
  projectDocumentSegments,
} from "@reintersect/tiptap/isomorphic/projection";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { gatherRelatedMemories } from "#decisions/gatherMemories";
import {
  type DECISION_REACTION_QUERY,
  decisionMessageReactions,
  gatherDecisionReactions,
} from "#decisions/gatherReactions";
import { loadDecisionObjectReferences } from "#decisions/gatherReferences";
import { collectShortcodes, resolveCustomEmojiLegend } from "#emoji/customEmojiLegend";
import { loadPollResults } from "#polls/results";

const DECISION_CONVERSATION_MAX_LENGTH = 200_000;

class DecisionConversationTooLargeError extends Schema.TaggedError<DecisionConversationTooLargeError>()(
  "DecisionConversationTooLargeError",
  {
    conversationId: Schema.String,
    length: Schema.Number,
  },
) {}

type PostForDecision = Prisma.TeamMessageBoardPostGetPayload<{
  include: {
    author: { select: typeof ACTOR_IDENTITY_SELECT };
    team: true;
    reactions: typeof DECISION_REACTION_QUERY;
  };
}>;

type CommentForDecision = Prisma.TeamMessageBoardPostCommentGetPayload<{
  include: {
    author: { select: typeof ACTOR_IDENTITY_SELECT };
    reactions: typeof DECISION_REACTION_QUERY;
  };
}>;

interface MemberReference {
  readonly memberId: string;
  readonly displayName: string;
  readonly firstName?: string;
  readonly kind?: "app";
}

interface GatherDecisionConversationOptions {
  post: PostForDecision;
  comments: readonly CommentForDecision[];
  anchorReplyId: Option.Option<string>;
  resolutionNote: Option.Option<{
    readonly messageId: string;
    readonly createdAt: string;
    readonly document: JSONContent;
  }>;
  requestedByMemberId: string;
  referenceTime: string;
  timezone: string;
}

interface NamedMember {
  readonly id: string;
  readonly user: {
    readonly firstName: string | null;
    readonly lastName: string | null;
    readonly name: string;
  };
}

const memberNames = (member: NamedMember) => {
  const displayName = userDisplayName(member.user);

  return { displayName, firstName: member.user.firstName?.trim() || displayName };
};

const APP_DISPLAY_NAME_MAX_LENGTH = 200;

const authorReference = (author: PostForDecision["author"]) => {
  const identity = actorIdentity(author);

  return Option.match(identity.memberId, {
    onNone: () => ({
      memberId: identity.id,
      displayName: identity.name.slice(0, APP_DISPLAY_NAME_MAX_LENGTH),
      kind: "app" as const,
    }),
    onSome: (memberId) => ({
      memberId,
      displayName: identity.name,
      firstName: identity.firstName,
    }),
  });
};

const isMissingName = (member: NamedMember) =>
  member.user.name.trim() === "" || (member.user.firstName?.trim() ?? "") === "";

const mentionedMemberId = (segment: ProjectedSegment): Option.Option<string> =>
  segment.type === "mention" && segment.attrs.itemType === "person"
    ? Option.some(segment.attrs.id)
    : Option.none();

const segmentTexts = (segments: readonly ProjectedSegment[]) =>
  Array.filterMap(segments, (segment) =>
    segment.type === "text" ? Option.some(segment.text) : Option.none(),
  );

const uniqueMembers = (members: readonly MemberReference[]) =>
  Array.dedupeWith(members, (left, right) => left.memberId === right.memberId);

const mergeTextSegments = (segments: readonly DecisionContentSegment[]) =>
  Array.reduce(segments, [] as readonly DecisionContentSegment[], (merged, segment) => {
    const previous = Array.last(merged);
    if (segment.type !== "text" || Option.isNone(previous) || previous.value.type !== "text") {
      return [...merged, segment];
    }

    return [
      ...Array.dropRight(merged, 1),
      { type: "text" as const, text: `${previous.value.text}${segment.text}` },
    ];
  });

interface DecisionSegmentsOptions {
  readonly memberIds: HashSet.HashSet<string>;
  readonly references: HashMap.HashMap<string, DecisionObjectReference>;
  readonly segments: readonly ProjectedSegment[];
}

const decisionSegments = ({ memberIds, references, segments }: DecisionSegmentsOptions) => {
  const mapped = pipe(
    segments,
    Array.filterMap((segment): Option.Option<DecisionContentSegment> => {
      if (segment.type === "text") {
        const text = segment.text.replace(/\n{3,}/g, "\n\n");

        return text.length === 0 ? Option.none() : Option.some({ type: "text", text } as const);
      }

      if (segment.attrs.itemType === "person") {
        return HashSet.has(memberIds, segment.attrs.id)
          ? Option.some({ type: "personMention", memberId: segment.attrs.id } as const)
          : Option.none();
      }

      const objectKind = segment.attrs.itemType;

      if (objectKind !== "circle" && objectKind !== "post") {
        return Option.some({ type: "text" as const, text: `@${segment.attrs.text ?? "mention"}` });
      }

      const reference = HashMap.get(
        references,
        decisionObjectReferenceKey({ kind: objectKind, referenceId: segment.attrs.id }),
      );

      if (Option.isSome(reference)) {
        return Option.some({
          type: "reference",
          kind: objectKind,
          referenceId: segment.attrs.id,
        } as const);
      }

      return Option.some({ type: "text" as const, text: `@${segment.attrs.text ?? "mention"}` });
    }),
    mergeTextSegments,
  );

  return mapped.length === 0 ? ([{ type: "text", text: "(no written content)" }] as const) : mapped;
};

export const gatherDecisionConversation = Effect.fn("decision.gatherConversation")(function* ({
  post,
  comments,
  anchorReplyId,
  resolutionNote,
  requestedByMemberId,
  referenceTime,
  timezone,
}: GatherDecisionConversationOptions) {
  const db = yield* PrismaService;

  const pollResults = yield* loadPollResults({
    postId: post.id,
    documents: [post, ...comments].map(({ id, content }) => ({
      id,
      content: content as JSONContent,
    })),
  });
  const reactions = yield* gatherDecisionReactions({ orgId: post.team.orgId, post, comments });

  const authors = [post.author, ...Array.map(comments, (comment) => comment.author)];
  const authorMembers = Array.map(authors, authorReference);
  const projectedTitle = projectDocumentSegments(post.title);
  const projectedPost = projectDocumentSegments(post.content);
  const projectedComments = Array.map(comments, (comment) => ({
    comment,
    segments: projectDocumentSegments(comment.content),
  }));
  const projectedResolutionNote = Option.map(
    resolutionNote,
    ({ messageId, createdAt, document }) => ({
      messageId,
      createdAt,
      segments: projectDocumentSegments(document),
    }),
  );
  const projectedSegments = Array.flatten([
    projectedTitle,
    projectedPost,
    ...Array.map(projectedComments, (item) => item.segments),
    ...Array.map(Option.toArray(projectedResolutionNote), (note) => note.segments),
  ]);
  const lookupMemberIds = pipe(
    projectedSegments,
    Array.filterMap(mentionedMemberId),
    Array.append(requestedByMemberId),
    Array.appendAll(reactions.reactorMemberIds),
    HashSet.fromIterable,
    Array.fromIterable,
  );
  const fetchedMembers = yield* Effect.if(lookupMemberIds.length === 0, {
    onTrue: () => Effect.succeed([]),
    onFalse: () =>
      db.member.findMany({
        where: {
          id: { in: lookupMemberIds },
          organizationId: post.team.orgId,
        },
        include: { user: true },
      }),
  });
  const members = uniqueMembers([
    ...authorMembers,
    ...Array.map(fetchedMembers, (member) => ({
      memberId: member.id,
      ...memberNames(member),
    })),
  ]);
  const membersMissingNames = pipe(
    [
      ...Array.filterMap(authors, (author) => Option.fromNullable(author.member)),
      ...fetchedMembers,
    ],
    Array.filter(isMissingName),
    Array.map((author) => author.id),
    Array.dedupe,
  );

  if (Array.isNonEmptyReadonlyArray(membersMissingNames)) {
    yield* Effect.logWarning("Decision conversation member is missing a name").pipe(
      Effect.annotateLogs({ memberIds: membersMissingNames, postId: post.id }),
    );
  }

  const memberIds = HashSet.fromIterable(Array.map(members, (member) => member.memberId));
  const personMemberIds = pipe(
    members,
    Array.filter((member) => member.kind !== "app"),
    Array.map((member) => member.memberId),
    HashSet.fromIterable,
  );

  if (!HashSet.has(personMemberIds, requestedByMemberId)) {
    return yield* Effect.dieMessage("Decision resolver is not a member of the post organization");
  }

  const objectReferences = yield* loadDecisionObjectReferences({
    organizationId: post.team.orgId,
    projectedSegments,
    requestedByMemberId,
  });
  const customEmoji = yield* resolveCustomEmojiLegend({
    orgId: post.team.orgId,
    names: collectShortcodes(segmentTexts(projectedSegments)),
    refs: [
      ...getCustomEmojiAttrs(
        post.title,
        post.content,
        ...Array.map(comments, (comment) => comment.content),
        ...Array.map(Option.toArray(resolutionNote), (note) => note.document),
      ),
      ...reactions.customEmojiRefs,
    ],
  });
  const memoryBackground = yield* gatherRelatedMemories({
    organizationId: post.team.orgId,
    projectedSegments,
    requestedBy: requestedByMemberId,
    teamId: post.teamId,
  });

  const resolutionNoteMessages = pipe(
    projectedResolutionNote,
    Option.map((note) => ({
      messageId: note.messageId,
      kind: "resolution_note" as const,
      authorMemberId: requestedByMemberId,
      parentMessageId: post.id,
      createdAt: note.createdAt,
      content: decisionSegments({
        memberIds,
        references: objectReferences.byKey,
        segments: note.segments,
      }),
    })),
    Option.toArray,
  );

  const messages = [
    {
      messageId: post.id,
      kind: "post" as const,
      authorMemberId: post.author.id,
      parentMessageId: null,
      createdAt: post.createdAt.toISOString(),
      content: [
        ...memoryBackground,
        ...pollResults
          .filter(({ messageId }) => messageId === post.id)
          .map(({ text }) => ({ type: "text" as const, text: `\n\n${text}\n\n` })),
        ...decisionSegments({
          memberIds,
          references: objectReferences.byKey,
          segments: projectedPost,
        }),
      ],
      ...decisionMessageReactions({
        signals: reactions.signalsByMessageId,
        messageId: post.id,
        memberIds,
      }),
    },
    ...Array.map(projectedComments, ({ comment, segments }) => ({
      messageId: comment.id,
      kind: "reply" as const,
      authorMemberId: comment.author.id,
      parentMessageId: comment.repliesToId ?? post.id,
      createdAt: comment.createdAt.toISOString(),
      content: [
        ...decisionSegments({ memberIds, references: objectReferences.byKey, segments }),
        ...pollResults
          .filter(({ messageId }) => messageId === comment.id)
          .map(({ text }) => ({ type: "text" as const, text: `\n\n${text}` })),
      ],
      ...decisionMessageReactions({
        signals: reactions.signalsByMessageId,
        messageId: comment.id,
        memberIds,
      }),
    })),
    ...resolutionNoteMessages,
  ];
  const unvalidatedConversation = {
    schemaVersion: "1",
    conversationId: post.id,
    referenceTime,
    timezone,
    anchorMessageId: Option.getOrNull(anchorReplyId),
    resolution: {
      resolverMemberId: requestedByMemberId,
      mode: Option.isSome(anchorReplyId) ? "reply_and_resolve" : "resolve",
    },
    title: decisionSegments({
      memberIds,
      references: objectReferences.byKey,
      segments: projectedTitle,
    }),
    members,
    references: objectReferences.references,
    messages,
    ...Array.match(customEmoji, {
      onEmpty: () => ({}),
      onNonEmpty: (entries) => ({
        customEmoji: Array.map(entries, (entry) => ({
          name: `:${entry.name}:`,
          meaning: entry.meaning,
          removed: entry.removed,
        })),
      }),
    }),
  };
  const encodedLength = JSON.stringify(unvalidatedConversation).length;

  if (encodedLength > DECISION_CONVERSATION_MAX_LENGTH) {
    return yield* new DecisionConversationTooLargeError({
      conversationId: post.id,
      length: encodedLength,
    });
  }

  const conversation = yield* Schema.decodeUnknown(DecisionConversationSchema)(
    unvalidatedConversation,
  );

  const prepared = yield* prepareDecisionConversation(conversation);

  yield* Effect.annotateCurrentSpan({
    "decision.conversation.reaction_count": Array.reduce(
      prepared.conversation.messages,
      0,
      (total, message) =>
        total + Array.reduce(message.reactions ?? [], 0, (sum, reaction) => sum + reaction.count),
    ),
    "decision.conversation.custom_emoji_count": customEmoji.length,
  });

  return prepared.conversation;
});
