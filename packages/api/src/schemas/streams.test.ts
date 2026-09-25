import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  ReintersectStreamErrorResponseSchema,
  ReintersectStreamEventPayloadSchema,
  ReintersectStreamEventResponseSchema,
  STREAM_UNSUPPORTED_NODE_TYPES,
} from "./streams";

const document = { type: "doc", content: [{ type: "paragraph" }] };
const decodePayload = Schema.decodeUnknownSync(ReintersectStreamEventPayloadSchema);

describe("Reintersect stream schemas", () => {
  it("decodes a markdown body with every optional field", () => {
    const payload = {
      title: "Deploy finished",
      body: "**main** is live",
      thread_key: "deploy:main",
      name: "Deploy bot",
      avatar_url: "https://example.com/bot.png",
      idempotency_key: "delivery-1",
    };

    expect(decodePayload(payload)).toEqual(payload);
  });

  it("decodes a document without a body", () => {
    expect(decodePayload({ document })).toEqual({ document });
  });

  it("requires exactly one of body or document", () => {
    expect(() => decodePayload({ body: "Hi", document })).toThrow(
      "Provide exactly one of body or document.",
    );
    expect(() => decodePayload({ title: "Empty" })).toThrow(
      "Provide exactly one of body or document.",
    );
  });

  it("rejects unknown keys", () => {
    expect(() => decodePayload({ body: "Hi", event: "deploy" })).toThrow();
  });

  it.each([
    "http://example.com/bot.png",
    "https://",
    "https://example.com/a b.png",
    `https://example.com/${"a".repeat(2048)}`,
  ])("rejects avatar_url %s", (avatar_url) => {
    expect(() => decodePayload({ body: "Hi", avatar_url })).toThrow();
  });

  it.each([
    { body: "" },
    { body: "x".repeat(40_001) },
    { body: "Hi", title: "x".repeat(301) },
    { body: "Hi", title: "   " },
    { body: "Hi", thread_key: "x".repeat(201) },
    { body: "Hi", name: "x".repeat(81) },
    { body: "Hi", idempotency_key: "x".repeat(201) },
  ])("enforces field limits", (payload) => {
    expect(() => decodePayload(payload)).toThrow();
  });

  it("accepts values at the field limits", () => {
    const payload = {
      body: "x".repeat(40_000),
      title: "x".repeat(300),
      thread_key: "x".repeat(200),
      name: "x".repeat(80),
      idempotency_key: "x".repeat(200),
    };

    expect(decodePayload(payload)).toEqual(payload);
  });

  it("round-trips accepted and rejected responses", () => {
    const accepted = {
      ok: true,
      conversation_id: "conversation-id",
      url: "https://app.reintersect.com/circles/eng/conversation-id",
      created: false,
    } as const;
    const rejected = {
      ok: false,
      error: "rate_limited",
      message: "Too many events.",
      retry_after_seconds: 30,
    } as const;

    expect(
      Schema.encodeSync(ReintersectStreamEventResponseSchema)(
        Schema.decodeUnknownSync(ReintersectStreamEventResponseSchema)(accepted),
      ),
    ).toEqual(accepted);
    expect(
      Schema.encodeSync(ReintersectStreamErrorResponseSchema)(
        Schema.decodeUnknownSync(ReintersectStreamErrorResponseSchema)(rejected),
      ),
    ).toEqual(rejected);
    expect(() =>
      Schema.decodeUnknownSync(ReintersectStreamErrorResponseSchema)({
        ok: false,
        error: "unknown_code",
        message: "Nope.",
      }),
    ).toThrow();
  });

  it("lists every node type a stream document can't contain", () => {
    expect(STREAM_UNSUPPORTED_NODE_TYPES).toStrictEqual([
      "mention",
      "file",
      "image",
      "filePlaceholder",
      "imagePlaceholder",
    ]);
  });
});
