import * as Sse from "@effect/experimental/Sse";
import {
  CircleNamingSchema,
  CircleReviewSchema,
  escalationPrompt,
  LlmEscalationSchema,
  namingPrompt,
  reviewPrompt,
} from "@reintersect/chat-import/grouping";
import { Array, Chunk, Effect, Number, Option, Schema, Stream } from "effect";
import { afterAll, describe, expect, it } from "vitest";
import { FAKE_GROUPING_ESCALATION_MODEL } from "./openRouter";
import { startFakeSlack } from "./server";

const NAMING_MODEL = "reintersect-e2e/slack-grouping-naming";

const EMBEDDING_MODEL = "reintersect-e2e/slack-grouping-embedding";

const WORKSPACE_NAME = "Fake Slack";

const SSE_SLICE_LENGTH = 7;

const Usage = Schema.Struct({
  prompt_tokens: Schema.Number,
  completion_tokens: Schema.Number,
  total_tokens: Schema.Number,
  cost: Schema.Number,
});

const StreamChunk = Schema.Struct({
  id: Schema.String,
  created: Schema.Number,
  model: Schema.TemplateLiteral(Schema.String, Schema.Literal("/"), Schema.String),
  choices: Schema.Array(
    Schema.Struct({
      index: Schema.Number,
      delta: Schema.Struct({ role: Schema.Literal("assistant"), content: Schema.String }),
      finish_reason: Schema.optional(Schema.Literal("stop")),
    }),
  ),
  usage: Schema.optional(Usage),
});

const Completion = Schema.Struct({
  object: Schema.Literal("chat.completion"),
  model: Schema.String,
  choices: Schema.Tuple(
    Schema.Struct({
      message: Schema.Struct({ role: Schema.Literal("assistant"), content: Schema.String }),
      finish_reason: Schema.Literal("stop"),
    }),
  ),
  usage: Usage,
});

const Embeddings = Schema.Struct({
  object: Schema.Literal("list"),
  model: Schema.String,
  data: Schema.Array(
    Schema.Struct({
      object: Schema.Literal("embedding"),
      embedding: Schema.Array(Schema.Number),
      index: Schema.Int,
    }),
  ),
  usage: Schema.Struct({
    prompt_tokens: Schema.Number,
    total_tokens: Schema.Number,
    cost: Schema.Number,
  }),
});

const fakeSlack = startFakeSlack(0);

afterAll(async () => {
  await (await fakeSlack).close();
});

const post = async (path: string, payload: unknown) => {
  const { port } = await fakeSlack;

  return fetch(`http://127.0.0.1:${port}/__openrouter/api/v1${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
};

const structuredRequest = (schemaName: string) => ({
  response_format: {
    type: "json_schema",
    json_schema: { name: schemaName, schema: {}, strict: true },
  },
});

const streamedCompletion = async (response: Response) => {
  const body = Array.fromIterable(await response.text());
  const events = await Stream.fromIterable(
    Array.map(Array.chunksOf(body, SSE_SLICE_LENGTH), (slice) => slice.join("")),
  ).pipe(
    Stream.pipeThroughChannel(Sse.makeChannel()),
    Stream.runCollect,
    Effect.map(Chunk.toReadonlyArray),
    Effect.runPromise,
  );
  const data = Array.map(events, (event) => event.data);
  const chunks = Array.map(Array.dropRight(data, 1), (chunk) =>
    Schema.decodeUnknownSync(Schema.parseJson(StreamChunk))(chunk),
  );

  return {
    done: Option.getOrNull(Array.last(data)),
    chunks,
    content: Array.flatMap(chunks, (chunk) =>
      Array.map(chunk.choices, (choice) => choice.delta.content),
    ).join(""),
  };
};

const channel = (name: string) => ({
  name,
  topic: "",
  purpose: `Where #${name} happens`,
  memberCount: 4,
});

const vectorNorm = (vector: ReadonlyArray<number>) =>
  Math.sqrt(Number.sumAll(Array.map(vector, (value) => value * value)));

const cosine = (left: ReadonlyArray<number>, right: ReadonlyArray<number>) =>
  Number.sumAll(Array.zipWith(left, right, (a, b) => a * b));

describe("fake OpenRouter", () => {
  it("streams one distinct team circle per naming community as SSE chunks", async () => {
    const response = await post("/chat/completions", {
      model: NAMING_MODEL,
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        {
          role: "user",
          content: namingPrompt({
            providerLabel: "Slack",
            workspaceName: WORKSPACE_NAME,
            communities: [
              {
                communityId: 4,
                size: 2,
                channels: [channel("engineering"), channel("eng-alerts")],
                neighborChannelNames: ["design"],
              },
              {
                communityId: 7,
                size: 1,
                channels: [channel("incident-2026-01-db")],
                neighborChannelNames: [],
              },
              {
                communityId: 9,
                size: 1,
                channels: [channel("incident-2026-01-api")],
                neighborChannelNames: [],
              },
            ],
          }),
        },
      ],
      ...structuredRequest("circle_naming"),
    });

    expect(response.headers.get("content-type")).toBe("text/event-stream");

    const { done, chunks, content } = await streamedCompletion(response);
    const final = Array.last(chunks).pipe(Option.getOrThrow);
    const naming = Schema.decodeUnknownSync(Schema.parseJson(CircleNamingSchema))(content);

    expect(done).toBe("[DONE]");
    expect(chunks.length).toBeGreaterThan(2);
    expect(final.choices[0]?.finish_reason).toBe("stop");
    expect(final.usage?.cost).toBeGreaterThan(0);
    expect(Array.map(naming.circles, ({ communityId, name }) => [communityId, name])).toEqual([
      [4, "Engineering"],
      [7, "Incident 2026 01"],
      [9, "Incident 2026 9"],
    ]);
    expect(Array.every(naming.circles, (circle) => circle.kind === "team" && circle.coherent)).toBe(
      true,
    );
  });

  it("streams an empty circle review", async () => {
    const response = await post("/chat/completions", {
      model: NAMING_MODEL,
      stream: true,
      messages: [
        {
          role: "user",
          content: reviewPrompt({
            providerLabel: "Slack",
            workspaceName: WORKSPACE_NAME,
            circles: [
              {
                communityId: 4,
                name: "Engineering",
                description: "Builders",
                sampleChannelNames: [],
              },
              { communityId: 7, name: "Design", description: "Designers", sampleChannelNames: [] },
            ],
          }),
        },
      ],
      ...structuredRequest("circle_review"),
    });
    const { content } = await streamedCompletion(response);

    expect(Schema.decodeUnknownSync(Schema.parseJson(CircleReviewSchema))(content)).toEqual({
      merges: [],
      renames: [],
    });
  });

  it("answers escalation with each channel's first likely circle, or an unsure first circle", async () => {
    const { prompt, channelHandles, circleHandles } = escalationPrompt({
      providerLabel: "Slack",
      workspaceName: WORKSPACE_NAME,
      circles: [
        {
          key: "circle-engineering",
          name: "Engineering",
          emoji: "💬",
          description: "Builders",
          kind: "team",
          communityIds: [4],
        },
        {
          key: "circle-design",
          name: "Design",
          emoji: "🎨",
          description: "Designers",
          kind: "team",
          communityIds: [7],
        },
      ],
      candidates: [
        {
          index: 3,
          sourceChannelId: "C_ONCALL",
          ...channel("eng-oncall"),
          candidateCircleKeys: ["circle-design", "circle-engineering"],
        },
        {
          index: 5,
          sourceChannelId: "C_RANDOM",
          ...channel("random"),
          candidateCircleKeys: [],
        },
      ],
    });
    const response = await post("/chat/completions", {
      model: FAKE_GROUPING_ESCALATION_MODEL,
      messages: [{ role: "user", content: [{ type: "text", text: prompt }] }],
      ...structuredRequest("generateObject"),
    });
    const completion = Schema.decodeUnknownSync(Completion)(await response.json());
    const escalation = Schema.decodeUnknownSync(Schema.parseJson(LlmEscalationSchema))(
      completion.choices[0].message.content,
    );

    expect(completion.model).toBe(FAKE_GROUPING_ESCALATION_MODEL);
    expect(completion.usage.cost).toBeGreaterThan(0);
    expect(
      Array.map(escalation.answers, (answer) => ({
        channel: channelHandles.get(answer.handle),
        circle: circleHandles.get(answer.circle) ?? answer.circle,
        kind: answer.kind,
        confident: answer.confident,
        important: answer.important,
      })),
    ).toEqual([
      {
        channel: "C_ONCALL",
        circle: "circle-design",
        kind: "team",
        confident: true,
        important: true,
      },
      {
        channel: "C_RANDOM",
        circle: "circle-engineering",
        kind: "team",
        confident: false,
        important: true,
      },
    ]);
  });

  it("embeds texts as deterministic unit vectors that share tokens", async () => {
    const texts = ["incident db outage", "incident api outage", "team lunch"];
    const response = await post("/embeddings", {
      model: EMBEDDING_MODEL,
      input: texts,
      dimensions: 512,
      encoding_format: "float",
    });
    const embeddings = Schema.decodeUnknownSync(Embeddings)(await response.json());
    const vectors = Array.map(embeddings.data, (item) => item.embedding);
    const single = Schema.decodeUnknownSync(Embeddings)(
      await (await post("/embeddings", { model: EMBEDDING_MODEL, input: texts[0] })).json(),
    );

    expect(Array.map(embeddings.data, (item) => item.index)).toEqual([0, 1, 2]);
    expect(embeddings.model).toBe(EMBEDDING_MODEL);
    expect(embeddings.usage.prompt_tokens).toBeGreaterThan(0);
    expect(Array.every(vectors, (vector) => vector.length === 512)).toBe(true);
    Array.forEach(vectors, (vector) => expect(vectorNorm(vector)).toBeCloseTo(1, 10));
    expect(cosine(vectors[0], vectors[1])).toBeGreaterThan(cosine(vectors[0], vectors[2]));
    expect(single.data[0]?.embedding).toEqual(vectors[0]);
  });

  it("refuses a chat request it has no answer for with a 400 the worker will not retry", async () => {
    const response = await post("/chat/completions", {
      model: "reintersect-e2e/unknown",
      messages: [{ role: "user", content: "Write a title" }],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        code: 400,
        message:
          "The e2e model has no answer for model reintersect-e2e/unknown, schema name none, schema keys []",
      },
    });
  });

  it("answers a structured chat task over HTTP in the shape the OpenRouter client decodes", async () => {
    const response = await post("/chat/completions", {
      model: "reintersect-e2e/same_topic",
      messages: [{ role: "user", content: "Compare the two conversations." }],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "generateObject",
          schema: { type: "object", properties: { relation: {}, confidence: {} } },
          strict: true,
        },
      },
    });
    const completion = Schema.decodeUnknownSync(Completion)(await response.json());

    expect(completion.model).toBe("reintersect-e2e/same_topic");
    expect(completion.usage.cost).toBeGreaterThan(0);
    expect(JSON.parse(completion.choices[0].message.content)).toEqual({
      relation: "different",
      confidence: 0.95,
    });
  });
});
