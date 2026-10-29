import type { StoryGate } from "@reintersect/effect/schema";
import type { Node } from "@tiptap/pm/model";
import type { StoryAgentOp } from "./schema.ts";
import type { StoryStreamState, StoryStreams } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { gated, paragraph, privateSection, storyDoc, text } from "#testing/index";
import { appliedOf, childIds, nodeOf, run, TEAM } from "./testFixtures.ts";

interface Step {
  readonly doc: Node;
  readonly streams: StoryStreams;
}

const DOC = storyDoc("T", paragraph("p1", text("Prompt.")), paragraph("p2", text("After.")));

const frame = (seq: number, value: string, done = false): StoryAgentOp => ({
  _tag: "streamText",
  streamId: "st1",
  after: { blockId: "p1" },
  seq,
  text: value,
  done,
});

const COMMIT: StoryAgentOp = {
  _tag: "commitStream",
  streamId: "st1",
  blocks: [paragraph("f1", text("Final."))],
};

const CANCEL: StoryAgentOp = { _tag: "cancelStream", streamId: "st1" };

const START: Step = { doc: DOC, streams: new Map() };

const send = (step: Step, op: StoryAgentOp) => {
  const next = run({ doc: step.doc, ops: [op], options: { streams: step.streams } });

  return { doc: next.doc, streams: next.streams, result: next.results[0] };
};

describe("streamText", () => {
  it("opens the stream after the anchor block", () => {
    const first = send(START, frame(1, "Hello"));

    expect(childIds(first.doc)).toEqual([null, "p1", "s_st1_0", "p2"]);
    expect(nodeOf(first.doc, "s_st1_0").textContent).toBe("Hello");
    expect(appliedOf(first.result).blockIds).toEqual(["s_st1_0"]);
    expect(first.streams.get("st1")).toEqual({ seq: 1, phase: "open", updatedAt: 1000 });
  });

  it("applies absolute frames, adding and trimming paragraphs", () => {
    const first = send(START, frame(1, "Hello"));
    const grown = send(first, frame(2, "Hello world\n\nSecond"));
    const shrunk = send(grown, frame(3, "Short"));

    expect(childIds(grown.doc)).toEqual([null, "p1", "s_st1_0", "s_st1_1", "p2"]);
    expect(nodeOf(grown.doc, "s_st1_0").textContent).toBe("Hello world");
    expect(nodeOf(grown.doc, "s_st1_1").textContent).toBe("Second");
    expect(childIds(shrunk.doc)).toEqual([null, "p1", "s_st1_0", "p2"]);
    expect(nodeOf(shrunk.doc, "s_st1_0").textContent).toBe("Short");
  });

  it("ignores repeated and older frames", () => {
    const first = send(START, frame(1, "Hello"));
    const second = send(first, frame(2, "Hello there"));
    const repeated = send(second, frame(2, "Hello there"));
    const older = send(repeated, frame(1, "Hello"));

    expect(repeated.doc.eq(second.doc)).toBe(true);
    expect(older.doc.eq(second.doc)).toBe(true);
    expect(appliedOf(older.result).blockIds).toEqual([]);
    expect(older.streams.get("st1")?.seq).toBe(2);
  });

  it("closes the stream after the last frame", () => {
    const done = send(send(START, frame(1, "Hello")), frame(2, "Hello.", true));
    const late = send(done, frame(3, "Hello again"));

    expect(done.streams.get("st1")?.phase).toBe("done");
    expect(late.result).toMatchObject({ _tag: "rejected", reason: "streamClosed" });
  });

  it("treats removed stream blocks as a closed stream", () => {
    const { results } = run({
      doc: DOC,
      ops: [frame(2, "Hello")],
      options: {
        streams: new Map<string, StoryStreamState>([
          ["st1", { seq: 1, phase: "open", updatedAt: 0 }],
        ]),
      },
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "streamClosed" });
  });

  it("needs the pass to cover where the stream lands", () => {
    const { results } = run({
      doc: DOC,
      ops: [frame(1, "Hello")],
      options: { passGateCovers: (gate) => gate !== null },
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
  });
});

describe("stream frames under different gates", () => {
  const OPEN: StoryStreams = new Map<string, StoryStreamState>([
    ["st1", { seq: 1, phase: "open", updatedAt: 0 }],
  ]);

  const SPLIT = storyDoc(
    "T",
    privateSection({ blockId: "s1", gate: TEAM }, paragraph("s_st1_0", text("Hello"))),
    paragraph("s_st1_1", text("World")),
  );

  const TEAM_PASS = { passGateCovers: (gate: StoryGate | null) => gate === TEAM, streams: OPEN };

  it("checks every frame against the gate where that frame sits", () => {
    const { doc, results } = run({
      doc: SPLIT,
      ops: [frame(2, "Hello again\nWorld again")],
      options: TEAM_PASS,
    });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(doc.eq(SPLIT)).toBe(true);
  });

  it("writes a frame that stays under its own covered gate", () => {
    const { doc, results } = run({
      doc: SPLIT,
      ops: [frame(2, "Hello again")],
      options: TEAM_PASS,
    });

    expect(results[0]?._tag).toBe("applied");
    expect(nodeOf(doc, "s_st1_0").textContent).toBe("Hello again");
  });

  it("refuses to commit frames that sit under different gates", () => {
    const { doc, results } = run({ doc: SPLIT, ops: [COMMIT], options: { streams: OPEN } });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(doc.eq(SPLIT)).toBe(true);
  });

  it("refuses to commit frames that hold text someone made private", () => {
    const narrowed = storyDoc(
      "T",
      paragraph("s_st1_0", text("Hello")),
      paragraph("s_st1_1", text("World "), gated("secret", TEAM)),
    );
    const { doc, results } = run({ doc: narrowed, ops: [COMMIT], options: { streams: OPEN } });

    expect(results[0]).toMatchObject({ _tag: "rejected", reason: "gateViolation" });
    expect(doc.eq(narrowed)).toBe(true);
  });
});

describe("commitStream", () => {
  it("swaps the stream blocks for the final blocks", () => {
    const streamed = send(send(START, frame(1, "Hello\nWorld")), frame(2, "Hello\nWorld", true));
    const committed = send(streamed, COMMIT);
    const result = appliedOf(committed.result);

    expect(childIds(committed.doc)).toEqual([null, "p1", "f1", "p2"]);
    expect(result.blockIds).toEqual(["s_st1_0", "s_st1_1", "f1"]);
    expect(result.inverse).toEqual([
      { _tag: "removeBlock", blockId: "f1", expectedHash: expect.any(String) },
    ]);
    expect(committed.streams.get("st1")?.phase).toBe("ended");
    expect(send(committed, COMMIT).result).toMatchObject({ reason: "streamClosed" });
  });

  it("rejects a stream that never opened", () => {
    expect(send(START, COMMIT).result).toMatchObject({ reason: "streamClosed" });
  });
});

describe("cancelStream", () => {
  it("removes the stream blocks and closes the stream", () => {
    const cancelled = send(send(START, frame(1, "Hello")), CANCEL);

    expect(cancelled.doc.eq(DOC)).toBe(true);
    expect(send(cancelled, frame(2, "Hello again")).result).toMatchObject({
      reason: "streamClosed",
    });
  });
});
