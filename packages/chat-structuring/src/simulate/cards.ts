import type { ActResult, ChatMessage, ConversationCard } from "#contract/index";
import type { LabelEntry } from "./types.ts";
import { Array, Duration, Option, Order, pipe, Record } from "effect";
import { hasAct, tagActs } from "#acts/index";
import { SMALLTALK, TITLE_MAX_LENGTH } from "#contract/index";

const UNTITLED = "Untitled conversation";

const ACT_CONTEXT = 3;

const LAST_MESSAGES = 3;

export type ActLookup = ReadonlyMap<string, Pick<ActResult, "acts" | "addressedTo">>;

export interface BuildCardsOptions {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly labels: ReadonlyMap<string, LabelEntry>;
  readonly acts?: ActLookup;
  readonly nowMs: number;
  readonly liveWindow: Duration.Duration;
}

interface Indexed {
  readonly message: ChatMessage;
  readonly index: number;
}

export const conversationOf = (labels: ReadonlyMap<string, LabelEntry>, messageId: string) =>
  pipe(
    Option.fromNullable(labels.get(messageId)),
    Option.flatMap(({ conversation }) => conversation),
  );

const titleStandIn = (opener: ChatMessage) => {
  const text = opener.text.replace(/\s+/g, " ").trim();

  return text === "" ? UNTITLED : text.slice(0, TITLE_MAX_LENGTH);
};

interface OpenQuestionsOptions {
  readonly members: ReadonlyArray<Indexed>;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly known: ActLookup;
}

const openQuestions = ({ members, stream, known }: OpenQuestionsOptions) =>
  Array.filterMap(members, ({ message, index }) => {
    const { acts, addressedTo } = Option.getOrElse(Option.fromNullable(known.get(message.id)), () =>
      tagActs({ message, context: Array.takeRight(Array.take(stream, index), ACT_CONTEXT) }),
    );

    if (!(hasAct({ acts }, "question") || hasAct({ acts }, "request"))) return Option.none();

    const answered = Array.some(
      members,
      (later) => later.index > index && Array.contains(addressedTo, later.message.authorId),
    );

    return Array.isNonEmptyReadonlyArray(addressedTo) && !answered
      ? Option.some({ messageId: message.id, askedBy: message.authorId, addressedTo })
      : Option.none();
  });

const participantsOf = (members: ReadonlyArray<Indexed>) =>
  pipe(
    Array.groupBy(members, ({ message }) => message.authorId),
    Record.toEntries,
    Array.map(([id, authored]) => ({
      id,
      messageCount: authored.length,
      lastAt: Array.lastNonEmpty(authored).message.createdAt,
    })),
  );

interface CardOfOptions {
  readonly id: string;
  readonly members: Array.NonEmptyReadonlyArray<Indexed>;
  readonly stream: ReadonlyArray<ChatMessage>;
  readonly known: ActLookup;
}

const cardOf = ({ id, members, stream, known }: CardOfOptions): ConversationCard => {
  const questions = openQuestions({ members, stream, known });
  const messages = Array.map(members, ({ message }) => message);

  return {
    id,
    title: titleStandIn(Array.headNonEmpty(messages)),
    line: "",
    status: "discussing",
    explicit: false,
    participants: participantsOf(members),
    openQuestions: questions,
    waitingOn: Array.dedupe(Array.flatMap(questions, ({ addressedTo }) => addressedTo)),
    references: Array.dedupe(Array.flatMap(messages, ({ references }) => references)),
    lastMessages: Array.takeRight(messages, LAST_MESSAGES),
    messageCount: messages.length,
    lastActivityAt: Array.lastNonEmpty(messages).createdAt,
    createdAt: Array.headNonEmpty(messages).createdAt,
  };
};

const byLastActivityDescending = Order.reverse(
  Order.mapInput(Order.string, ({ lastActivityAt }: ConversationCard) => lastActivityAt),
);

export const buildCards = ({
  messages,
  labels,
  acts = new Map(),
  nowMs,
  liveWindow,
}: BuildCardsOptions) => {
  const groups = pipe(
    Array.map(messages, (message, index) => ({ message, index })),
    Array.filterMap((indexed) =>
      pipe(
        conversationOf(labels, indexed.message.id),
        Option.filter((conversation) => conversation !== SMALLTALK),
        Option.map((conversation) => [conversation, indexed] as const),
      ),
    ),
    Array.groupBy(([conversation]) => conversation),
    Record.toEntries,
    Array.map(([id, entries]) =>
      cardOf({
        id,
        members: Array.map(entries, ([, indexed]) => indexed),
        stream: messages,
        known: acts,
      }),
    ),
  );
  const [dormant, live] = Array.partition(
    groups,
    ({ lastActivityAt }) => nowMs - Date.parse(lastActivityAt) <= Duration.toMillis(liveWindow),
  );

  return { live, dormant: Array.sort(dormant, byLastActivityDescending) };
};
