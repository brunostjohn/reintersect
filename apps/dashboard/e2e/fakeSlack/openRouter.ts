import { Array, Either, Match, Number, Option, pipe, Schema } from "effect";
import { fakeEmbedding } from "./embeddings";
import {
  FAKE_REVIEW_ANSWER,
  fakeChannelKindAnswer,
  fakeEscalationAnswer,
  fakeNamingAnswer,
} from "./grouping";
import { ChatCompletionRequest, promptText, schemaItemKeys, schemaName } from "./modelRequest";
import { taskAnswer } from "./modelTasks";
import { type FakeAnswer, slowMillis } from "./modelText";

export const OPENROUTER_PATH_PREFIX = "/__openrouter/api/v1";

export const FAKE_GROUPING_ESCALATION_MODEL = "reintersect-e2e/slack-grouping-escalation";

const FAKE_PROVIDER = "Reintersect E2E";

const FAKE_CALL_COST_USD = 0.0001;

const DEFAULT_EMBEDDING_DIMENSIONS = 512;

const STREAM_PIECE_LENGTH = 48;

const CHARACTERS_PER_TOKEN = 4;

const UNREADABLE_STATUS = 400;

const CHANNEL_KIND_ANSWER_KEYS = "handle,kind";

const EmbeddingsRequest = Schema.Struct({
  model: Schema.String,
  input: Schema.Union(Schema.String, Schema.Array(Schema.String)),
  dimensions: Schema.optionalWith(Schema.Int, {
    nullable: true,
    default: () => DEFAULT_EMBEDDING_DIMENSIONS,
  }),
});

const jsonReply = (status: number, payload: unknown) => ({
  status,
  contentType: "application/json; charset=utf-8",
  body: JSON.stringify(payload),
  delayMs: 0,
});

const errorReply = (status: number, message: string) =>
  jsonReply(status, { error: { code: status, message } });

const approximateTokens = (text: string) => Math.ceil(text.length / CHARACTERS_PER_TOKEN);

const groupingAnswer = (request: ChatCompletionRequest) => {
  const prompt = promptText(request);

  return Match.value({
    schemaName: schemaName(request),
    model: request.model,
    answerKeys: schemaItemKeys(request, "answers").join(","),
  }).pipe(
    Match.when({ schemaName: "circle_naming" }, () => Option.some(fakeNamingAnswer(prompt))),
    Match.when({ schemaName: "circle_review" }, () => Option.some(FAKE_REVIEW_ANSWER)),
    Match.when({ answerKeys: CHANNEL_KIND_ANSWER_KEYS }, () =>
      Option.some(fakeChannelKindAnswer(prompt)),
    ),
    Match.when({ model: FAKE_GROUPING_ESCALATION_MODEL }, () =>
      Option.some(fakeEscalationAnswer(prompt)),
    ),
    Match.orElse(() => Option.none()),
  );
};

interface FakeCompletion {
  readonly request: ChatCompletionRequest;
  readonly content: string;
}

const completionMeta = (request: ChatCompletionRequest) => ({
  id: `gen-e2e-${Date.now()}`,
  created: Math.floor(Date.now() / 1000),
  model: request.model,
  provider: FAKE_PROVIDER,
});

const completionUsage = ({ request, content }: FakeCompletion) => {
  const promptTokens = approximateTokens(promptText(request));
  const completionTokens = approximateTokens(content);

  return {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: promptTokens + completionTokens,
    cost: FAKE_CALL_COST_USD,
  };
};

const streamedReply = (completion: FakeCompletion) => {
  const meta = { ...completionMeta(completion.request), object: "chat.completion.chunk" };
  const pieces = pipe(
    Array.fromIterable(completion.content),
    Array.chunksOf(STREAM_PIECE_LENGTH),
    Array.map((characters) => characters.join("")),
  );
  const chunks = Array.append(
    Array.map(pieces, (piece) => ({
      ...meta,
      choices: [{ index: 0, delta: { role: "assistant", content: piece } }],
    })),
    {
      ...meta,
      choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: "stop" }],
      usage: completionUsage(completion),
    },
  );
  const events = [
    ": OPENROUTER PROCESSING",
    ...Array.map(chunks, (chunk) => `data: ${JSON.stringify(chunk)}`),
    "data: [DONE]",
  ];

  return {
    status: 200,
    contentType: "text/event-stream",
    body: Array.map(events, (event) => `${event}\n\n`).join(""),
    delayMs: 0,
  };
};

const completedReply = (completion: FakeCompletion) =>
  jsonReply(200, {
    ...completionMeta(completion.request),
    object: "chat.completion",
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: completion.content },
        finish_reason: "stop",
      },
    ],
    usage: completionUsage(completion),
  });

const fakeAnswer = (request: ChatCompletionRequest): FakeAnswer =>
  Option.match(groupingAnswer(request), {
    onSome: Either.right,
    onNone: () => taskAnswer(request),
  });

const refusedReply = (reason: string) => {
  process.stderr.write(`[fake model] ${reason}\n`);

  return errorReply(UNREADABLE_STATUS, reason);
};

const answeredReply = (request: ChatCompletionRequest, answer: unknown) => {
  const completion = { request, content: JSON.stringify(answer) };
  const reply = request.stream ? streamedReply(completion) : completedReply(completion);

  return { ...reply, delayMs: slowMillis(promptText(request)) };
};

const chatCompletionReply = (body: string) =>
  Option.match(Schema.decodeUnknownOption(Schema.parseJson(ChatCompletionRequest))(body), {
    onNone: () => refusedReply("The e2e model could not read the request"),
    onSome: (request) =>
      Either.match(fakeAnswer(request), {
        onLeft: refusedReply,
        onRight: (answer) => answeredReply(request, answer),
      }),
  });

const embeddingsReply = (body: string) =>
  Option.match(Schema.decodeUnknownOption(Schema.parseJson(EmbeddingsRequest))(body), {
    onNone: () => errorReply(400, "The e2e embedder could not read the request"),
    onSome: ({ model, input, dimensions }) => {
      const texts = Array.ensure(input);
      const promptTokens = Number.sumAll(Array.map(texts, approximateTokens));

      return jsonReply(200, {
        id: `emb-e2e-${Date.now()}`,
        object: "list",
        model,
        data: Array.map(texts, (text, index) => ({
          object: "embedding",
          embedding: fakeEmbedding(text, dimensions),
          index,
        })),
        usage: {
          prompt_tokens: promptTokens,
          total_tokens: promptTokens,
          cost: FAKE_CALL_COST_USD,
        },
      });
    },
  });

export const fakeOpenRouterReply = (path: string, body: string) =>
  Match.value(path).pipe(
    Match.when("/chat/completions", () => chatCompletionReply(body)),
    Match.when("/embeddings", () => embeddingsReply(body)),
    Match.orElse(() => errorReply(404, "not_found")),
  );
