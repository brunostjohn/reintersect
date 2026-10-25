import { Either, Record, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { StatusPhaseSchema } from "./card.ts";
import { StatusExternalWaitSchema, StatusOutputSchema, TitleOutputSchema } from "./cardTasks.ts";
import { ChatMessageSchema, DESCRIPTION_MAX } from "./message.ts";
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

  it("decodes a message without blocks or attachment text as it always has", () => {
    const decoded = Schema.decodeUnknownSync(ChatMessageSchema)(MESSAGE);

    expect(decoded).not.toHaveProperty("blocks");
    expect(decoded.attachments).toEqual([{ kind: "image", name: "error.png" }]);
  });

  it("decodes attachment descriptions and blocks", () => {
    const decoded = Schema.decodeUnknownEither(ChatMessageSchema)({
      ...MESSAGE,
      attachments: [
        { kind: "image", name: "error.png", caption: "An error toast", text: "Export failed" },
      ],
      blocks: [
        { kind: "app", title: "Deploy approval", summary: "2 of 3 approved" },
        { kind: "reference", title: "Fix login redirect" },
        { kind: "run", summary: "running" },
        { kind: "decision" },
      ],
    });

    expect(Either.isRight(decoded)).toBe(true);
  });

  it("rejects an unknown block kind, an empty block title and an attachment text past its bound", () => {
    const decode = Schema.decodeUnknownEither(ChatMessageSchema);

    expect(Either.isLeft(decode({ ...MESSAGE, blocks: [{ kind: "embed" }] }))).toBe(true);
    expect(Either.isLeft(decode({ ...MESSAGE, blocks: [{ kind: "app", title: "" }] }))).toBe(true);
    expect(
      Either.isLeft(
        decode({
          ...MESSAGE,
          attachments: [{ kind: "image", text: "x".repeat(2 * DESCRIPTION_MAX + 3) }],
        }),
      ),
    ).toBe(true);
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

  it("decodes a status answer with or without the outside waits it relays", () => {
    const decode = Schema.decodeUnknownEither(StatusOutputSchema);
    const answer = {
      statusId: "waiting",
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds: ["m1"],
      confidence: 0.8,
    };

    expect(Either.isRight(decode(answer))).toBe(true);
    expect(Either.isRight(decode({ ...answer, relayed: [{ wait: "x1", messageId: "m2" }] }))).toBe(
      true,
    );
    expect(Either.isLeft(decode({ ...answer, relayed: [{ wait: "", messageId: "m2" }] }))).toBe(
      true,
    );
  });

  it("describes an outside wait by its handle, name and why", () => {
    const decode = Schema.decodeUnknownEither(StatusExternalWaitSchema);

    expect(
      Either.isRight(decode({ handle: "x1", name: "Sam Lee", why: "Send the questionnaire" })),
    ).toBe(true);
    expect(Either.isLeft(decode({ name: "Sam Lee", why: "Send the questionnaire" }))).toBe(true);
  });

  it("registers an input and output schema for all thirteen tasks", () => {
    expect(Record.keys(STRUCTURING_TASK_SCHEMAS).sort()).toEqual(
      [...StructuringTaskSchema.literals].sort(),
    );
    expect(StructuringTaskSchema.literals).toHaveLength(13);
  });
});
