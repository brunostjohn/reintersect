import type {
  CandidateCard,
  ChatMessage,
  ConversationCard,
} from "@reintersect/chat-structuring/contract";
import { JSONSchema, Schema } from "effect";
import { fakeOpenRouterReply } from "./openRouter";

export const BASE_MS = Date.parse("2026-10-12T09:00:00.000Z");

export const PEOPLE = { maya: "Maya Okafor", kai: "Kai Tran", bo: "Bo Lindqvist" };

const MINUTE_MS = 60_000;

const Completion = Schema.Struct({
  object: Schema.Literal("chat.completion"),
  model: Schema.String,
  choices: Schema.Tuple(
    Schema.Struct({
      message: Schema.Struct({ role: Schema.Literal("assistant"), content: Schema.String }),
      finish_reason: Schema.Literal("stop"),
    }),
  ),
  usage: Schema.Struct({ cost: Schema.Number }),
});

const Refusal = Schema.Struct({
  error: Schema.Struct({ code: Schema.Number, message: Schema.String }),
});

export const minutesAfter = (minutes: number) =>
  new Date(BASE_MS + minutes * MINUTE_MS).toISOString();

export const chatMessage = (message: Partial<ChatMessage> & Pick<ChatMessage, "id">) =>
  ({
    authorId: "maya",
    authorKind: "member",
    createdAt: minutesAfter(0),
    text: "",
    mentions: [],
    references: [],
    attachments: [],
    reactions: [],
    source: "native",
    ...message,
  }) satisfies ChatMessage;

export const conversationCard = (card: Partial<ConversationCard> & Pick<ConversationCard, "id">) =>
  ({
    title: "",
    line: "",
    status: "discussing",
    explicit: false,
    participants: [],
    openQuestions: [],
    waitingOn: [],
    references: [],
    lastMessages: [],
    messageCount: 0,
    lastActivityAt: minutesAfter(0),
    ...card,
  }) satisfies ConversationCard;

export const liveCard = (card: Partial<ConversationCard> & Pick<ConversationCard, "id">) =>
  ({ ...conversationCard(card), candidateSource: "live" }) satisfies CandidateCard;

export interface AskFakeOptions<A, I> {
  readonly model: string;
  readonly prompt: string;
  readonly schema: Schema.Schema<A, I>;
}

export const askFake = <A, I>({ model, prompt, schema }: AskFakeOptions<A, I>) =>
  fakeOpenRouterReply(
    "/chat/completions",
    JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      response_format: {
        type: "json_schema",
        json_schema: { name: "generateObject", schema: JSONSchema.make(schema), strict: true },
      },
    }),
  );

export const answerFrom = <A, I>(options: AskFakeOptions<A, I>) => {
  const completion = Schema.decodeUnknownSync(Schema.parseJson(Completion))(askFake(options).body);

  return Schema.decodeUnknownSync(Schema.parseJson(options.schema))(
    completion.choices[0].message.content,
  );
};

export const refusalFrom = <A, I>(options: AskFakeOptions<A, I>) => {
  const reply = askFake(options);

  return {
    status: reply.status,
    message: Schema.decodeUnknownSync(Schema.parseJson(Refusal))(reply.body).error.message,
  };
};
