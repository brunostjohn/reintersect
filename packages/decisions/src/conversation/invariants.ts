import type { DecisionValidationIssue, DecisionValidationPath } from "#shared/types";
import type {
  DecisionCallReference,
  DecisionContentSegment,
  DecisionConversationFields,
  DecisionMessage,
  DecisionReaction,
} from "./schemas";
import { reintersectCallRef } from "@reintersect/effect/schema";
import { Array, HashSet, Option } from "effect";
import { makeDecisionValidationIssue } from "#shared/validation";
import { decisionObjectReferenceKey } from "./types";

const unknownReference = (path: DecisionValidationPath, kind: "member" | "message" | "object") =>
  makeDecisionValidationIssue({
    code: "unknown_reference",
    path,
    message: `Unknown ${kind} reference`,
  });

const conversationInvariant = (path: DecisionValidationPath, message: string) =>
  makeDecisionValidationIssue({ code: "conversation_invariant", path, message });

interface DuplicateIdsOptions {
  readonly path: DecisionValidationPath;
  readonly field: "memberId" | "messageId" | "partId" | "reference identity";
  readonly values: readonly string[];
}

const duplicateIds = ({ path, field, values }: DuplicateIdsOptions) =>
  HashSet.size(HashSet.fromIterable(values)) === values.length
    ? []
    : [
        makeDecisionValidationIssue({
          code: "duplicate_id",
          path,
          message: `${field} values must be unique`,
        }),
      ];

interface MentionIssuesOptions {
  readonly basePath: DecisionValidationPath;
  readonly segments: readonly DecisionContentSegment[];
  readonly memberIds: HashSet.HashSet<string>;
  readonly referenceIds: HashSet.HashSet<string>;
}

const mentionIssues = ({ basePath, segments, memberIds, referenceIds }: MentionIssuesOptions) =>
  Array.flatMap(segments, (segment, index) => {
    if (segment.type === "personMention" && !HashSet.has(memberIds, segment.memberId)) {
      return [unknownReference([...basePath, index, "memberId"], "member")];
    }
    if (
      segment.type === "reference" &&
      !HashSet.has(referenceIds, decisionObjectReferenceKey(segment))
    ) {
      return [unknownReference([...basePath, index, "referenceId"], "object")];
    }

    return [];
  });

interface ReactionIssuesOptions {
  readonly basePath: DecisionValidationPath;
  readonly reactions: readonly DecisionReaction[];
  readonly memberIds: HashSet.HashSet<string>;
}

const reactionIssues = ({ basePath, reactions, memberIds }: ReactionIssuesOptions) =>
  Array.flatMap(reactions, (reaction, reactionIndex) => [
    ...Array.filterMap(reaction.memberIds, (memberId, memberIndex) =>
      HashSet.has(memberIds, memberId)
        ? Option.none()
        : Option.some(
            unknownReference([...basePath, reactionIndex, "memberIds", memberIndex], "member"),
          ),
    ),
    ...(reaction.count >= reaction.memberIds.length
      ? []
      : [
          conversationInvariant(
            [...basePath, reactionIndex, "count"],
            "A reaction count cannot be lower than its listed members",
          ),
        ]),
  ]);

interface MessageIssuesOptions {
  readonly message: DecisionMessage;
  readonly index: number;
  readonly memberIds: HashSet.HashSet<string>;
  readonly messageIds: HashSet.HashSet<string>;
  readonly referenceIds: HashSet.HashSet<string>;
}

const messageIssues = ({
  message,
  index,
  memberIds,
  messageIds,
  referenceIds,
}: MessageIssuesOptions) => [
  ...(HashSet.has(memberIds, message.authorMemberId)
    ? []
    : [unknownReference(["messages", index, "authorMemberId"], "member")]),
  ...(message.kind === "reply" && message.parentMessageId === null
    ? [
        conversationInvariant(
          ["messages", index, "parentMessageId"],
          "A reply must reference a parent message",
        ),
      ]
    : []),
  ...(message.parentMessageId !== null && !HashSet.has(messageIds, message.parentMessageId)
    ? [unknownReference(["messages", index, "parentMessageId"], "message")]
    : []),
  ...(message.parentMessageId !== null && message.parentMessageId === message.messageId
    ? [
        conversationInvariant(
          ["messages", index, "parentMessageId"],
          "A message cannot be its own parent",
        ),
      ]
    : []),
  ...mentionIssues({
    basePath: ["messages", index, "content"],
    segments: message.content,
    memberIds,
    referenceIds,
  }),
  ...reactionIssues({
    basePath: ["messages", index, "reactions"],
    reactions: message.reactions ?? [],
    memberIds,
  }),
];

const callReferenceIssues = (reference: DecisionCallReference, index: number) => [
  ...(reference.referenceId === reintersectCallRef(reference.callId)
    ? []
    : [
        conversationInvariant(
          ["references", index, "referenceId"],
          "A call reference must use its canonical call identity",
        ),
      ]),
  ...(reference.identifier === `call:${reference.callId}`
    ? []
    : [
        conversationInvariant(
          ["references", index, "identifier"],
          "A call reference identifier must name its call",
        ),
      ]),
  ...Array.flatMap(reference.parts, (part, partIndex) => [
    ...(part.call.callId === reference.callId &&
    part.call.transcriptVersion === reference.transcriptVersion
      ? []
      : [
          conversationInvariant(
            ["references", index, "parts", partIndex, "call"],
            "A transcript part must belong to the reference's call and transcript version",
          ),
        ]),
    ...(part.partId === part.call.segmentId
      ? []
      : [
          conversationInvariant(
            ["references", index, "parts", partIndex, "partId"],
            "A transcript part identity must match its segment",
          ),
        ]),
  ]),
];

const resourceIssues = (conversation: DecisionConversationFields) =>
  Array.flatMap(conversation.references ?? [], (reference, index) => {
    if (reference.kind !== "resource") return [];

    const partIds = Array.map(reference.parts, (part) => part.partId);
    const truncated = Array.some(reference.parts, (part) => part.truncated);
    const incomplete = truncated || reference.omittedKinds.length > 0;

    return [
      ...(reference.provider === "reintersect" ? callReferenceIssues(reference, index) : []),
      ...duplicateIds({ path: ["references", index, "parts"], field: "partId", values: partIds }),
      ...(reference.unavailableReason !== null && reference.parts.length > 0
        ? [
            conversationInvariant(
              ["references", index, "parts"],
              "An unavailable resource cannot carry quotable parts",
            ),
          ]
        : []),
      ...((reference.coverage === "partial") === incomplete
        ? []
        : [
            conversationInvariant(
              ["references", index, "coverage"],
              "Coverage must be partial exactly when parts were truncated or omitted",
            ),
          ]),
    ];
  });

export const conversationInvariants = (
  conversation: DecisionConversationFields,
): readonly DecisionValidationIssue[] => {
  const memberIdValues = Array.map(conversation.members, (member) => member.memberId);
  const messageIdValues = Array.map(conversation.messages, (message) => message.messageId);
  const referenceIdValues = Array.map(conversation.references ?? [], decisionObjectReferenceKey);
  const memberIds = HashSet.fromIterable(memberIdValues);
  const messageIds = HashSet.fromIterable(messageIdValues);
  const referenceIds = HashSet.fromIterable(referenceIdValues);
  const rootPosts = Array.filter(conversation.messages, (message) => message.kind === "post");
  const resolutionNotes = Array.filter(
    conversation.messages,
    (message) => message.kind === "resolution_note",
  );
  const rootPostId = rootPosts[0]?.messageId;
  const anchorMessage =
    conversation.anchorMessageId === null
      ? Option.none()
      : Array.findFirst(
          conversation.messages,
          (message) => message.messageId === conversation.anchorMessageId,
        );

  return [
    ...duplicateIds({ path: ["members"], field: "memberId", values: memberIdValues }),
    ...Array.flatMap(conversation.memberNameMatches ?? [], (match, index) =>
      HashSet.has(memberIds, match.memberId)
        ? []
        : [unknownReference(["memberNameMatches", index, "memberId"], "member")],
    ),
    ...duplicateIds({ path: ["messages"], field: "messageId", values: messageIdValues }),
    ...duplicateIds({
      path: ["references"],
      field: "reference identity",
      values: referenceIdValues,
    }),
    ...(rootPosts.length === 1 && rootPosts[0]?.parentMessageId === null
      ? []
      : [conversationInvariant(["messages"], "A conversation must contain exactly one root post")]),
    ...(resolutionNotes.length <= 1
      ? []
      : [
          conversationInvariant(
            ["messages"],
            "A conversation can contain at most one resolution note",
          ),
        ]),
    ...(resolutionNotes.length === 0 || conversation.resolution !== undefined
      ? []
      : [conversationInvariant(["messages"], "A resolution note requires resolution context")]),
    ...Array.flatMap(conversation.messages, (message, index) =>
      messageIssues({ message, index, memberIds, messageIds, referenceIds }),
    ),
    ...Array.flatMap(conversation.messages, (message, index) =>
      message.kind !== "resolution_note"
        ? []
        : [
            ...(message.authorMemberId === conversation.resolution?.resolverMemberId
              ? []
              : [
                  conversationInvariant(
                    ["messages", index, "authorMemberId"],
                    "A resolution note must be authored by the resolver",
                  ),
                ]),
            ...(message.parentMessageId === rootPostId
              ? []
              : [
                  conversationInvariant(
                    ["messages", index, "parentMessageId"],
                    "A resolution note must reference the root post",
                  ),
                ]),
          ],
    ),
    ...resourceIssues(conversation),
    ...mentionIssues({
      basePath: ["title"],
      segments: conversation.title,
      memberIds,
      referenceIds,
    }),
    ...(conversation.anchorMessageId !== null &&
    !HashSet.has(messageIds, conversation.anchorMessageId)
      ? [unknownReference(["anchorMessageId"], "message")]
      : []),
    ...(conversation.resolution?.resolverMemberId !== undefined &&
    !HashSet.has(memberIds, conversation.resolution.resolverMemberId)
      ? [unknownReference(["resolution", "resolverMemberId"], "member")]
      : []),
    ...(conversation.resolution?.mode !== "reply_and_resolve"
      ? []
      : Option.match(anchorMessage, {
          onNone: () =>
            conversation.anchorMessageId === null
              ? [
                  conversationInvariant(
                    ["resolution", "mode"],
                    "reply_and_resolve requires an anchorMessageId",
                  ),
                ]
              : [],
          onSome: (message) =>
            message.kind === "reply"
              ? []
              : [
                  conversationInvariant(
                    ["anchorMessageId"],
                    "reply_and_resolve requires an anchorMessageId for a reply",
                  ),
                ],
        })),
  ];
};
