import { Either, Record, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { StatusPhaseSchema } from "./card.ts";
import { TitleOutputSchema } from "./cardTasks.ts";
import { ChatMessageSchema } from "./message.ts";
import { AssignOutputSchema } from "./placementTasks.ts";
import { STRUCTURING_TASK_SCHEMAS, StructuringTaskSchema } from "./tasks.ts";

const MESSAGE = {
  id: "m1",
  authorId: "ada",
  authorKind: "member",
  createdAt: "2026-10-05T08:58:00.000Z",
  text: "@Kai can you look at [ref:github:pr:2062]?",
  mentions: ["kai"],
  references: ["github:pr:2062"],
  attachments: [{ kind: "image", name: "error.png" }],
  reactions: [{ emoji: "👍", actorIds: ["kai"] }],
  source: "native",
};

describe("ChatMessage", () => {
  it("decodes the shared shape", () => {
    expect(Either.isRight(Schema.decodeUnknownEither(ChatMessageSchema)(MESSAGE))).toBe(true);
  });

  it("rejects a timestamp that is not ISO 8601", () => {
    const decoded = Schema.decodeUnknownEither(ChatMessageSchema)({
      ...MESSAGE,
      createdAt: "yesterday",
    });

    expect(Either.isLeft(decoded)).toBe(true);
  });

  it("rejects an unknown source", () => {
    const decoded = Schema.decodeUnknownEither(ChatMessageSchema)({ ...MESSAGE, source: "teams" });

    expect(Either.isLeft(decoded)).toBe(true);
  });
});

describe("status phases", () => {
  it("uses the stored phase names", () => {
    expect(StatusPhaseSchema.literals).toEqual([
      "discussing",
      "waiting",
      "agreed",
      "decided",
      "doing",
      "done",
      "quiet",
    ]);
  });
});

describe("assign output", () => {
  const decode = Schema.decodeUnknownEither(AssignOutputSchema);

  it("lets two targets open the same new conversation", () => {
    const decoded = decode({
      assignments: [
        { messageId: "m1", conversation: "new:1", confidence: 0.8 },
        { messageId: "m2", conversation: "new:1", confidence: 0.7 },
        { messageId: "m3", conversation: "smalltalk", confidence: 0.9 },
        { messageId: "m4", conversation: "c_8f2", confidence: 0.95 },
      ],
      newConversations: [{ key: "1", titleHint: "Invite limit for big teams" }],
    });

    expect(Either.isRight(decoded)).toBe(true);
  });

  it("rejects a new conversation without a newConversations entry", () => {
    const decoded = decode({
      assignments: [{ messageId: "m1", conversation: "new:2", confidence: 0.8 }],
      newConversations: [{ key: "1", titleHint: "Invite limit" }],
    });

    expect(Either.isLeft(decoded)).toBe(true);
  });

  it("rejects duplicate new conversation keys and prefixed keys", () => {
    const duplicate = decode({
      assignments: [],
      newConversations: [
        { key: "1", titleHint: "One" },
        { key: "1", titleHint: "Again" },
      ],
    });
    const prefixed = decode({
      assignments: [],
      newConversations: [{ key: "new:1", titleHint: "One" }],
    });

    expect(Either.isLeft(duplicate)).toBe(true);
    expect(Either.isLeft(prefixed)).toBe(true);
  });
});

describe("task outputs", () => {
  it("caps titles and forbids a trailing period", () => {
    const decode = Schema.decodeUnknownEither(TitleOutputSchema);

    expect(Either.isRight(decode({ title: "Invite rate limit blocks big teams" }))).toBe(true);
    expect(Either.isLeft(decode({ title: "Invite rate limit blocks big teams." }))).toBe(true);
    expect(Either.isLeft(decode({ title: "x".repeat(61) }))).toBe(true);
  });

  it("registers an input and output schema for all fourteen tasks", () => {
    expect(Record.keys(STRUCTURING_TASK_SCHEMAS).sort()).toEqual(
      [...StructuringTaskSchema.literals].sort(),
    );
    expect(StructuringTaskSchema.literals).toHaveLength(14);
  });
});
