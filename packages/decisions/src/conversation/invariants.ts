import type {
  DecisionContentSegment,
  DecisionConversationFields,
  DecisionMessage,
} from "./schemas";
import { Array, HashSet, type Schema } from "effect";

const issue = (path: ReadonlyArray<PropertyKey>, message: string): Schema.FilterIssue => ({
  path,
  message,
});

const unknownReference = (path: ReadonlyArray<PropertyKey>, value: string) =>
  issue(path, `Unknown reference "${value}"`);

const uniqueIssue = (path: ReadonlyArray<PropertyKey>, field: string, values: readonly string[]) =>
  HashSet.size(HashSet.fromIterable(values)) === values.length
    ? []
    : [issue(path, `${field} values must be unique`)];

const mentionIssues = (
  basePath: ReadonlyArray<PropertyKey>,
  segments: readonly DecisionContentSegment[],
  memberIds: HashSet.HashSet<string>,
) =>
  Array.flatMap(segments, (segment, index) =>
    segment.type === "personMention" && !HashSet.has(memberIds, segment.memberId)
      ? [unknownReference([...basePath, index, "memberId"], segment.memberId)]
      : [],
  );

const messageIssues = (
  message: DecisionMessage,
  index: number,
  memberIds: HashSet.HashSet<string>,
  messageIds: HashSet.HashSet<string>,
) => [
  ...(HashSet.has(memberIds, message.authorMemberId)
    ? []
    : [unknownReference(["messages", index, "authorMemberId"], message.authorMemberId)]),
  ...(message.kind === "reply" && message.parentMessageId === null
    ? [issue(["messages", index, "parentMessageId"], "A reply must reference a parent message")]
    : []),
  ...(message.parentMessageId !== null && !HashSet.has(messageIds, message.parentMessageId)
    ? [unknownReference(["messages", index, "parentMessageId"], message.parentMessageId)]
    : []),
  ...(message.parentMessageId !== null && message.parentMessageId === message.messageId
    ? [issue(["messages", index, "parentMessageId"], "A message cannot be its own parent")]
    : []),
  ...mentionIssues(["messages", index, "content"], message.content, memberIds),
];

export const conversationInvariants = (conversation: DecisionConversationFields) => {
  const memberIdValues = Array.map(conversation.members, (member) => member.memberId);
  const messageIdValues = Array.map(conversation.messages, (message) => message.messageId);
  const memberIds = HashSet.fromIterable(memberIdValues);
  const messageIds = HashSet.fromIterable(messageIdValues);
  const rootPosts = Array.filter(conversation.messages, (message) => message.kind === "post");
  const resolutionNotes = Array.filter(
    conversation.messages,
    (message) => message.kind === "resolution_note",
  );
  const rootPostId = rootPosts[0]?.messageId;

  return [
    ...uniqueIssue(["members"], "memberId", memberIdValues),
    ...uniqueIssue(["messages"], "messageId", messageIdValues),
    ...(rootPosts.length === 1 && rootPosts[0]?.parentMessageId === null
      ? []
      : [issue(["messages"], "A conversation must contain exactly one root post")]),
    ...(resolutionNotes.length <= 1
      ? []
      : [issue(["messages"], "A conversation can contain at most one resolution note")]),
    ...(resolutionNotes.length === 0 || conversation.resolution !== undefined
      ? []
      : [issue(["messages"], "A resolution note requires resolution context")]),
    ...Array.flatMap(conversation.messages, (message, index) =>
      messageIssues(message, index, memberIds, messageIds),
    ),
    ...Array.flatMap(conversation.messages, (message, index) =>
      message.kind !== "resolution_note"
        ? []
        : [
            ...(message.authorMemberId === conversation.resolution?.resolverMemberId
              ? []
              : [
                  issue(
                    ["messages", index, "authorMemberId"],
                    "A resolution note must be authored by the resolver",
                  ),
                ]),
            ...(message.parentMessageId === rootPostId
              ? []
              : [
                  issue(
                    ["messages", index, "parentMessageId"],
                    "A resolution note must reference the root post",
                  ),
                ]),
          ],
    ),
    ...mentionIssues(["title"], conversation.title, memberIds),
    ...(conversation.anchorMessageId !== null &&
    !HashSet.has(messageIds, conversation.anchorMessageId)
      ? [unknownReference(["anchorMessageId"], conversation.anchorMessageId)]
      : []),
    ...(conversation.resolution?.resolverMemberId != null &&
    !HashSet.has(memberIds, conversation.resolution.resolverMemberId)
      ? [
          unknownReference(
            ["resolution", "resolverMemberId"],
            conversation.resolution.resolverMemberId,
          ),
        ]
      : []),
    ...(conversation.resolution?.mode === "reply_and_resolve" &&
    conversation.anchorMessageId === null
      ? [issue(["resolution", "mode"], "reply_and_resolve requires an anchorMessageId")]
      : []),
  ];
};
