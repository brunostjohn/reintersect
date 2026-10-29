import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  StoriesCollabRPC,
  StoryClientEditorSchema,
  StoryGateCommandSchema,
  StoryNodeJsonSchema,
  StoryViewSnapshotSchema,
} from "#collab/auth/rpc";

const decodeNode = Schema.decodeUnknownEither(StoryNodeJsonSchema);

const decodeCommand = Schema.decodeUnknownEither(StoryGateCommandSchema);

const DOC = {
  type: "doc",
  content: [
    { type: "storyTitle", content: [{ type: "text", text: "Launch" }] },
    {
      type: "paragraph",
      attrs: { id: "b1", nested: [1, { on: true, off: null }] },
      content: [
        { type: "text", text: "Hello", marks: [{ type: "gate", attrs: { gate: "member:a" } }] },
      ],
    },
    { type: "hiddenBlock", attrs: { id: "Aa0_-Aa0_-Aa0_-Aa0_-Aa" } },
  ],
};

describe("StoriesCollabRPC", () => {
  it("serves the ticket, snapshot and gate command", () => {
    expect([...StoriesCollabRPC.requests.keys()]).toStrictEqual([
      "StoryCollabTicket",
      "StoryViewSnapshot",
      "StoryGateCommand",
    ]);
  });
});

describe("StoryNodeJsonSchema", () => {
  it("round-trips a ProseMirror document with nested JSON attrs and marks", () => {
    expect(decodeNode(DOC)).toStrictEqual(Either.right(DOC));
  });

  it("rejects nodes without a type, non-string text and non-JSON attr values", () => {
    expect(Either.isLeft(decodeNode({ content: [] }))).toBe(true);
    expect(Either.isLeft(decodeNode({ type: "text", text: 4 }))).toBe(true);
    expect(Either.isLeft(decodeNode({ type: "p", attrs: { at: Number.NaN } }))).toBe(true);
    expect(Either.isLeft(decodeNode({ type: "p", attrs: { at: undefined } }))).toBe(true);
    expect(Either.isLeft(decodeNode({ type: "p", content: [{ type: "text", marks: [{}] }] }))).toBe(
      true,
    );
  });

  it("carries a snapshot without a room when collab is down", () => {
    const snapshot = { doc: DOC, room: null, token: null };

    expect(Schema.decodeUnknownEither(StoryViewSnapshotSchema)(snapshot)).toStrictEqual(
      Either.right(snapshot),
    );
  });
});

describe("StoryGateCommandSchema", () => {
  const anchor = { exact: "secret", prefix: "", suffix: "", start: 0 };

  it("accepts narrowing and confirmed widening by block ids and passage ranges", () => {
    expect(
      decodeCommand({ _tag: "narrow", writeId: "w1", blockIds: ["b1"], gate: "circle:t1" }),
    ).toStrictEqual(
      Either.right({
        _tag: "narrow",
        writeId: "w1",
        blockIds: ["b1"],
        ranges: [],
        gate: "circle:t1",
      }),
    );
    expect(
      Either.isRight(
        decodeCommand({
          _tag: "widen",
          writeId: "w2",
          blockIds: [],
          ranges: [{ blockId: "b2", anchor }],
          gate: "pair:a:b",
          confirmed: true,
        }),
      ),
    ).toBe(true);
  });

  it("requires a write id on every command and the confirm flag on widening", () => {
    expect(Either.isLeft(decodeCommand({ _tag: "narrow", blockIds: [], gate: "circle:t1" }))).toBe(
      true,
    );
    expect(
      Either.isLeft(
        decodeCommand({ _tag: "widen", writeId: "w3", blockIds: ["b1"], gate: "circle:t1" }),
      ),
    ).toBe(true);
  });

  it("rejects unknown commands and malformed gates", () => {
    expect(
      Either.isLeft(
        decodeCommand({ _tag: "clear", writeId: "w4", blockIds: [], gate: "circle:t1" }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decodeCommand({ _tag: "narrow", writeId: "w5", blockIds: [], gate: "pair:b:a" }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(decodeCommand({ _tag: "narrow", writeId: "w6", blockIds: [], gate: "story" })),
    ).toBe(true);
  });
});

describe("StoryClientEditorSchema", () => {
  const decodeEditor = Schema.decodeUnknownEither(StoryClientEditorSchema);

  it("carries the schema fingerprint and the editor guards", () => {
    expect(
      Either.isRight(decodeEditor({ schemaFingerprint: "f1", editorGuards: ["hiddenAnchors@1"] })),
    ).toBe(true);
    expect(Either.isLeft(decodeEditor({ schemaFingerprint: "f1" }))).toBe(true);
    expect(Either.isLeft(decodeEditor({ schemaFingerprint: "", editorGuards: [] }))).toBe(true);
  });
});
