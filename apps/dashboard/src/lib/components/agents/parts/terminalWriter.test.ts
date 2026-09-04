import type { TerminalWriterSink } from "./terminalWriter";
import { describe, expect, it } from "vitest";
import { createTerminalWriter } from "./terminalWriter";

const createFakeSink = () => {
  const writes: string[] = [];
  const pendingDone: Array<() => void> = [];
  const counts = { reset: 0, settle: 0 };

  const sink: TerminalWriterSink = {
    write: (data, done) => {
      writes.push(data);
      pendingDone.push(done);
    },
    reset: () => {
      counts.reset += 1;
    },
    settle: () => {
      counts.settle += 1;
    },
  };

  const flush = () => {
    const done = pendingDone.shift();
    if (!done) throw new Error("no write is in flight");

    done();
  };

  return { sink, writes, counts, flush, pendingDone };
};

describe("createTerminalWriter", () => {
  it("writes the first output without resetting", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.setOutput("a\n");

    expect(fake.writes).toEqual(["a\n"]);
    expect(fake.counts.reset).toBe(0);
  });

  it("writes only the appended suffix when the output grows", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.setOutput("a\n");
    fake.flush();
    writer.setOutput("a\nb\n");

    expect(fake.writes).toEqual(["a\n", "b\n"]);
    expect(fake.counts.reset).toBe(0);
  });

  it("resets once and rewrites when the output is not a prefix extension", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.setOutput("a\n");
    fake.flush();
    writer.setOutput("z\n");

    expect(fake.writes).toEqual(["a\n", "z\n"]);
    expect(fake.counts.reset).toBe(1);
  });

  it("does not write or settle when the output already matches", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.setOutput("a\n");
    fake.flush();
    writer.setOutput("a\n");

    expect(fake.writes).toEqual(["a\n"]);
    expect(fake.counts.settle).toBe(1);
    expect(fake.pendingDone).toHaveLength(0);
  });

  it("settles once per completed write", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.setOutput("a\n");

    expect(fake.counts.settle).toBe(0);

    fake.flush();

    expect(fake.counts.settle).toBe(1);

    writer.setOutput("a\nb\n");
    fake.flush();

    expect(fake.counts.settle).toBe(2);
  });

  it("writes the concatenation of fresh chunk contents", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.appendChunks([
      { cursor: 1, content: "a" },
      { cursor: 2, content: "b" },
    ]);

    expect(fake.writes).toEqual(["ab"]);
    expect(fake.counts.reset).toBe(0);
  });

  it("ignores chunks whose cursor was already written", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.appendChunks([
      { cursor: 1, content: "a" },
      { cursor: 2, content: "b" },
    ]);
    fake.flush();
    writer.appendChunks([
      { cursor: 1, content: "a" },
      { cursor: 2, content: "b" },
    ]);

    expect(fake.writes).toEqual(["ab"]);
  });

  it("writes only the fresh chunks when a batch overlaps a written cursor", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.appendChunks([{ cursor: 1, content: "a" }]);
    fake.flush();
    writer.appendChunks([
      { cursor: 1, content: "a" },
      { cursor: 2, content: "b" },
    ]);

    expect(fake.writes).toEqual(["a", "b"]);
  });

  it("queues a chunk behind an in-flight output write", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.setOutput("a\n");
    writer.appendChunks([{ cursor: 1, content: "b\n" }]);

    expect(fake.writes).toHaveLength(1);

    fake.flush();

    expect(fake.writes).toEqual(["a\n", "b\n"]);
  });

  it("queues an output write behind an in-flight chunk write", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.appendChunks([{ cursor: 1, content: "b\n" }]);
    writer.setOutput("a\n");

    expect(fake.writes).toEqual(["b\n"]);

    fake.flush();

    expect(fake.writes).toEqual(["b\n", "a\n"]);
  });

  it("writes from scratch again after clear", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.setOutput("a\n");
    fake.flush();
    writer.clear();
    writer.setOutput("a\n");

    expect(fake.writes).toEqual(["a\n", "a\n"]);
    expect(fake.counts.reset).toBe(0);
  });

  it("replays chunk cursors after clear", () => {
    const fake = createFakeSink();
    const writer = createTerminalWriter(fake.sink);

    writer.appendChunks([{ cursor: 1, content: "a" }]);
    fake.flush();
    writer.clear();
    writer.appendChunks([{ cursor: 1, content: "a" }]);

    expect(fake.writes).toEqual(["a", "a"]);
  });
});
