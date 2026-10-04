import type { ACTOR_IDENTITY_SELECT, Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import {
  DecisionConversationSchema,
  decisionObjectReferenceKey,
  prepareDecisionConversation,
} from "@reintersect/decisions";
import { getCustomEmojiAttrs } from "@reintersect/tiptap/isomorphic/contentHelpers";
import {
  type ProjectedSegment,
  projectDocumentSegments,
} from "@reintersect/tiptap/isomorphic/projection";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { budgetDecisionCallReferences } from "#decisions/callParts";
import { loadDecisionAttachmentContexts } from "#decisions/gatherAttachments";
import { loadDecisionCallReferences } from "#decisions/gatherCalls";
import { gatherDecisionMembers } from "#decisions/gatherMembers";
import { gatherRelatedMemories } from "#decisions/gatherMemories";
import {
  type DECISION_REACTION_QUERY,
  decisionMessageReactions,
  gatherDecisionReactions,
} from "#decisions/gatherReactions";
import { loadDecisionObjectReferences } from "#decisions/gatherReferences";
import { loadDecisionResourceReferences } from "#decisions/gatherResources";
import { decisionSegments } from "#decisions/gatherSegments";
import {
  annotateDecisionResourceBudget,
  budgetDecisionResourceReferences,
} from "#decisions/resourceReferences";
import { collectShortcodes, resolveCustomEmojiLegend } from "#emoji/customEmojiLegend";
import { loadPollResults } from "#polls/results";

const DECISION_CONVERSATION_MAX_LENGTH = 300_000;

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
  connectedCircle?: boolean;
}

const segmentTexts = (segments: readonly ProjectedSegment[]) =>
  Array.filterMap(segments, (segment) =>
    segment.type === "text" ? Option.some(segment.text) : Option.none(),
  );

export const gatherDecisionConversation = Effect.fn("decision.gatherConversation")(function* ({
  post,
  comments,
  anchorReplyId,
  resolutionNote,
  requestedByMemberId,
  referenceTime,
  timezone,
  connectedCircle = false,
}: GatherDecisionConversationOptions) {
  const pollResults = yield* loadPollResults({
    postId: post.id,
    documents: [post, ...comments].map(({ id, content }) => ({
      id,
      content: content as JSONContent,
    })),
  });
  const reactions = yield* gatherDecisionReactions({ orgId: post.team.orgId, post, comments });

  const projectedTitle = projectDocumentSegments(post.title);
  const projectedPost = projectDocumentSegments(post.content);
  const projectedComments = Array.map(comments, (comment) => ({
    comment,
    segments: projectDocumentSegments(comment.content),
  }));
  const gatheredReplyIds = HashSet.fromIterable(Array.map(comments, ({ id }) => id));
  const projectedResolutionNote = Option.map(
    resolutionNote,
    ({ messageId, createdAt, document }) => ({
      messageId,
      createdAt,
      segments: projectDocumentSegments(document),
    }),
  );
  const projectedMessages = [
    projectedTitle,
    projectedPost,
    ...Array.map(projectedComments, (item) => item.segments),
    ...Array.map(Option.toArray(projectedResolutionNote), (note) => note.segments),
  ];
  const projectedSegments = Array.flatten(projectedMessages);
  const { members, memberNameMatches, ambiguousMemberNames } = yield* gatherDecisionMembers({
    organizationId: post.team.orgId,
    postId: post.id,
    authors: [post.author, ...Array.map(comments, (comment) => comment.author)],
    messageSegments: projectedMessages,
    requestedByMemberId,
    reactorMemberIds: reactions.reactorMemberIds,
  });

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
    connectedCircle,
    organizationId: post.team.orgId,
    projectedSegments,
    requestedByMemberId,
    teamId: post.teamId,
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
  const resourceRead = yield* loadDecisionResourceReferences({
    connectedCircle,
    organizationId: post.team.orgId,
    postId: post.id,
    projectedSegments,
  });
  const callRead = yield* loadDecisionCallReferences({
    connectedCircle,
    organizationId: post.team.orgId,
    postId: post.id,
    teamId: post.teamId,
    requestedByMemberId,
    referenceTime,
  });
  const callMetadata = budgetDecisionCallReferences({ references: callRead.references, room: 0 });
  const resourceMetadata = budgetDecisionResourceReferences({
    resources: resourceRead.resources,
    room: 0,
    capturedAt: referenceTime,
  });
  const references = [
    ...objectReferences.references,
    ...resourceMetadata.references,
    ...callMetadata.references,
  ];
  const referencesByKey = HashMap.fromIterable(
    Array.map(references, (reference) => [decisionObjectReferenceKey(reference), reference]),
  );
  const segmentContext = {
    connectedCircle,
    memberIds,
    references: referencesByKey,
    resourceRefByUrl: resourceRead.refByUrl,
  };
  const memoryContext = yield* gatherRelatedMemories({
    connectedCircle,
    organizationId: post.team.orgId,
    postId: post.id,
    requestedBy: requestedByMemberId,
    teamId: post.teamId,
    referenceTime,
    title: projectedTitle,
    body: projectedPost,
    closeout: [
      ...Array.flatMap(Option.toArray(projectedResolutionNote), (note) => note.segments),
      ...pipe(
        anchorReplyId,
        Option.flatMap((id) =>
          Array.findFirst(projectedComments, ({ comment }) => comment.id === id),
        ),
        Option.orElse(() => Array.last(projectedComments)),
        Option.map(({ segments }) => segments),
        Option.getOrElse(() => []),
      ),
    ],
  });
  const attachmentContexts = yield* loadDecisionAttachmentContexts({
    organizationId: post.team.orgId,
    post,
    comments,
  });
  const attachmentContextFor = (messageId: string) =>
    Option.getOrElse(HashMap.get(attachmentContexts, messageId), () => ({}));

  const resolutionNoteMessages = pipe(
    projectedResolutionNote,
    Option.map((note) => ({
      messageId: note.messageId,
      kind: "resolution_note" as const,
      authorMemberId: requestedByMemberId,
      parentMessageId: post.id,
      createdAt: note.createdAt,
      content: decisionSegments({ ...segmentContext, segments: note.segments }),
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
        ...pollResults
          .filter(({ messageId }) => messageId === post.id)
          .map(({ text }) => ({ type: "text" as const, text: `\n\n${text}\n\n` })),
        ...decisionSegments({ ...segmentContext, segments: projectedPost }),
      ],
      ...attachmentContextFor(post.id),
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
      parentMessageId: pipe(
        Option.fromNullable(comment.repliesToId),
        Option.filter((parentId) => HashSet.has(gatheredReplyIds, parentId)),
        Option.getOrElse(() => post.id),
      ),
      createdAt: comment.createdAt.toISOString(),
      content: [
        ...decisionSegments({ ...segmentContext, segments }),
        ...pollResults
          .filter(({ messageId }) => messageId === comment.id)
          .map(({ text }) => ({ type: "text" as const, text: `\n\n${text}` })),
      ],
      ...attachmentContextFor(comment.id),
      ...decisionMessageReactions({
        signals: reactions.signalsByMessageId,
        messageId: comment.id,
        memberIds,
      }),
    })),
    ...resolutionNoteMessages,
  ];
  const baseConversation = {
    schemaVersion: "1",
    conversationId: post.id,
    referenceTime,
    timezone,
    anchorMessageId: Option.getOrNull(anchorReplyId),
    resolution: {
      resolverMemberId: requestedByMemberId,
      mode: Option.isSome(anchorReplyId) ? "reply_and_resolve" : "resolve",
    },
    title: decisionSegments({ ...segmentContext, segments: projectedTitle }),
    members,
    ...(memberNameMatches.length > 0 ? { memberNameMatches } : {}),
    ...(ambiguousMemberNames.length > 0 ? { ambiguousMemberNames } : {}),
    references,
    messages,
    ...(callRead.omitted ? { callsOmitted: true } : {}),
    ...Option.match(memoryContext, {
      onNone: () => ({}),
      onSome: (context) => ({ memoryContext: context }),
    }),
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
  const materialRoom = DECISION_CONVERSATION_MAX_LENGTH - JSON.stringify(baseConversation).length;
  const callBudget = budgetDecisionCallReferences({
    references: callRead.references,
    room: materialRoom,
  });
  const resourceBudget = budgetDecisionResourceReferences({
    resources: resourceRead.resources,
    room: materialRoom - callBudget.used,
    capturedAt: referenceTime,
  });
  yield* annotateDecisionResourceBudget(resourceBudget);
  const unvalidatedConversation = {
    ...baseConversation,
    references: [
      ...objectReferences.references,
      ...resourceBudget.references,
      ...callBudget.references,
    ],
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
