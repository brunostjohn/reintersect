import type { Checked } from "#shared/types";
import type {
  DecisionContentSegment,
  DecisionConversation,
  DecisionMember,
  DecisionMessage,
  DecisionObjectReference,
} from "./schemas";
import type {
  ConversationIndex,
  IndexedMember,
  IndexedMessage,
  PreparedDecisionConversation,
} from "./types";
import { Array, Effect, HashMap, Option, pipe, Schema } from "effect";
import { checked, finishChecked } from "#shared/validation";
import { conversationInvariants } from "./invariants";
import { DecisionConversationSchema } from "./schemas";
import {
  createEntityLookup,
  decisionObjectReferenceKey,
  MemberIdSchema,
  MessageIdSchema,
} from "./types";

const decodeMemberId = Schema.decodeSync(MemberIdSchema);
const decodeMessageId = Schema.decodeSync(MessageIdSchema);

const memberText = (member: DecisionMember) => `@${member.displayName}`;

interface SegmentTextOptions {
  readonly segments: readonly DecisionContentSegment[];
  readonly members: HashMap.HashMap<string, IndexedMember>;
  readonly references: HashMap.HashMap<string, DecisionObjectReference>;
}

const segmentText = ({ segments, members, references }: SegmentTextOptions) =>
  pipe(
    segments,
    Array.map((segment) => {
      if (segment.type === "text") return segment.text;

      if (segment.type === "personMention") {
        return pipe(
          HashMap.get(members, segment.memberId),
          Option.map(memberText),
          Option.getOrElse(() => ""),
        );
      }

      return pipe(
        HashMap.get(references, decisionObjectReferenceKey(segment)),
        Option.map((reference) => `@${reference.label}`),
        Option.getOrElse(() => ""),
      );
    }),
    Array.join(""),
  );

const indexedMember = (member: DecisionMember): IndexedMember => ({
  ...member,
  memberId: decodeMemberId(member.memberId),
});

interface IndexedMessageOptions {
  readonly message: DecisionMessage;
  readonly members: HashMap.HashMap<string, IndexedMember>;
  readonly references: HashMap.HashMap<string, DecisionObjectReference>;
  readonly titleText: string;
}

const indexedMessage = ({
  message,
  members,
  references,
  titleText,
}: IndexedMessageOptions): IndexedMessage => ({
  ...message,
  messageId: decodeMessageId(message.messageId),
  authorMemberId: decodeMemberId(message.authorMemberId),
  parentMessageId:
    message.parentMessageId === null ? null : decodeMessageId(message.parentMessageId),
  text:
    message.parentMessageId === null
      ? `${titleText}\n${segmentText({ segments: message.content, members, references })}`
      : segmentText({ segments: message.content, members, references }),
});

const createConversationIndex = (conversation: DecisionConversation): ConversationIndex => {
  const membersInOrder = Array.map(conversation.members, indexedMember);
  const memberMap = HashMap.fromIterable<string, IndexedMember>(
    Array.map(membersInOrder, (member) => [member.memberId, member] as const),
  );
  const referencesInOrder = conversation.references ?? [];
  const referenceMap = HashMap.fromIterable(
    Array.map(referencesInOrder, (reference) => [decisionObjectReferenceKey(reference), reference]),
  );
  const titleText = segmentText({
    segments: conversation.title,
    members: memberMap,
    references: referenceMap,
  });
  const messagesInOrder = Array.map(conversation.messages, (message) =>
    indexedMessage({ message, members: memberMap, references: referenceMap, titleText }),
  );
  const messageMap = HashMap.fromIterable<string, IndexedMessage>(
    Array.map(messagesInOrder, (message) => [message.messageId, message] as const),
  );

  return {
    members: createEntityLookup(memberMap, membersInOrder),
    messages: createEntityLookup(messageMap, messagesInOrder),
    references: createEntityLookup(referenceMap, referencesInOrder),
    titleText,
    rootMessage: Array.findFirst(messagesInOrder, (message) => message.kind === "post"),
    resolutionNote: Array.findFirst(
      messagesInOrder,
      (message) => message.kind === "resolution_note",
    ),
  };
};

export const prepareDecisionConversation = Effect.fn("decision.prepareConversation")(function* (
  conversation: DecisionConversation,
) {
  const index = createConversationIndex(conversation);
  const result: Checked<PreparedDecisionConversation> = checked(
    { conversation, index },
    conversationInvariants(conversation),
  );

  return yield* finishChecked(result);
});

export const decodePreparedDecisionConversation = Effect.fn("decision.decodePreparedConversation")(
  function* (input: unknown) {
    const conversation = yield* Schema.decodeUnknown(DecisionConversationSchema, { errors: "all" })(
      input,
    );

    return yield* prepareDecisionConversation(conversation);
  },
);

export type {
  ConversationIndex,
  IndexedMember,
  IndexedMessage,
  MemberId,
  MessageId,
  PreparedDecisionConversation,
} from "./types";
export { MemberIdSchema, MessageIdSchema } from "./types";
