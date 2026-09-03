import type { Checked } from "#shared/types";
import type {
  DecisionContentSegment,
  DecisionConversation,
  DecisionMember,
  DecisionMessage,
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
import { MemberIdSchema, MessageIdSchema } from "./types";

const decodeMemberId = Schema.decodeSync(MemberIdSchema);
const decodeMessageId = Schema.decodeSync(MessageIdSchema);

const createLookup = <K, V>(map: HashMap.HashMap<K, V>, orderedValues: readonly V[]) => ({
  get: (key: K) => HashMap.get(map, key),
  has: (key: K) => HashMap.has(map, key),
  values: () => orderedValues,
});

const memberText = (member: DecisionMember) => `@${member.displayName}`;

interface SegmentTextOptions {
  readonly segments: readonly DecisionContentSegment[];
  readonly members: HashMap.HashMap<string, IndexedMember>;
}

const segmentText = ({ segments, members }: SegmentTextOptions) =>
  pipe(
    segments,
    Array.map((segment) =>
      segment.type === "text"
        ? segment.text
        : pipe(
            HashMap.get(members, segment.memberId),
            Option.map(memberText),
            Option.getOrElse(() => ""),
          ),
    ),
    Array.join(""),
  );

const indexedMember = (member: DecisionMember): IndexedMember => ({
  ...member,
  memberId: decodeMemberId(member.memberId),
});

interface IndexedMessageOptions {
  readonly message: DecisionMessage;
  readonly members: HashMap.HashMap<string, IndexedMember>;
  readonly titleText: string;
}

const indexedMessage = ({
  message,
  members,
  titleText,
}: IndexedMessageOptions): IndexedMessage => ({
  ...message,
  messageId: decodeMessageId(message.messageId),
  authorMemberId: decodeMemberId(message.authorMemberId),
  parentMessageId:
    message.parentMessageId === null ? null : decodeMessageId(message.parentMessageId),
  text:
    message.parentMessageId === null
      ? `${titleText}\n${segmentText({ segments: message.content, members })}`
      : segmentText({ segments: message.content, members }),
});

const createConversationIndex = (conversation: DecisionConversation): ConversationIndex => {
  const membersInOrder = Array.map(conversation.members, indexedMember);
  const memberMap = HashMap.fromIterable<string, IndexedMember>(
    Array.map(membersInOrder, (member) => [member.memberId, member] as const),
  );
  const titleText = segmentText({ segments: conversation.title, members: memberMap });
  const messagesInOrder = Array.map(conversation.messages, (message) =>
    indexedMessage({ message, members: memberMap, titleText }),
  );
  const messageMap = HashMap.fromIterable<string, IndexedMessage>(
    Array.map(messagesInOrder, (message) => [message.messageId, message] as const),
  );

  return {
    members: createLookup(memberMap, membersInOrder),
    messages: createLookup(messageMap, messagesInOrder),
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
