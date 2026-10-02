import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  activityLine,
  claudeTaskOutputPath,
  emptyTaskOutput,
  HARNESS_TASK_OUTPUT_LIMIT,
  HARNESS_TASK_OUTPUT_TRUNCATED,
  nextTaskOutput,
} from "./harnessTaskOutput";

const SECRET = "hello-from-workspace";

const slice = (content: string) => ({ content, size: Buffer.byteLength(content) });

describe("claudeTaskOutputPath", () => {
  it("matches the output file the CLI reported in the captured turn", () => {
    expect(
      claudeTaskOutputPath({
        sessionId: "e294744c-4a83-4b7f-a2d4-7c232ba43925",
        taskId: "b92sw9t6q",
      }),
    ).toBe(
      "/tmp/claude-1000/-reintersect-sandbox/e294744c-4a83-4b7f-a2d4-7c232ba43925/tasks/b92sw9t6q.output",
    );
  });
});

describe("activityLine", () => {
  it("collapses whitespace, strips colour codes and caps the length", () => {
    expect(activityLine("  Running\n  ls -A\t/reintersect  ")).toBe("Running ls -A /reintersect");
    expect(activityLine("\u001b[32mok\u001b[0m")).toBe("ok");
    expect(Array.from(activityLine("x".repeat(200)))).toHaveLength(80);
    expect(activityLine("x".repeat(200)).endsWith("…")).toBe(true);
  });
});

describe("nextTaskOutput", () => {
  it("advances by the bytes read and numbers chunks from the next cursor", () => {
    const next = nextTaskOutput({
      output: emptyTaskOutput("/tmp/task.output"),
      slice: slice("tick 1\ntick 2\n"),
      secrets: [],
      final: false,
    });

    expect(next.chunks).toStrictEqual([{ cursor: 1, content: "tick 1\ntick 2\n" }]);
    expect(next.output).toMatchObject({ offset: 14, storedBytes: 14, nextCursor: 2, carry: "" });
    expect(next.lastLine).toStrictEqual(Option.some("tick 2"));
  });

  it("redacts a secret split across two reads", () => {
    const first = nextTaskOutput({
      output: emptyTaskOutput("/tmp/task.output"),
      slice: slice(`token=${SECRET.slice(0, 8)}`),
      secrets: [SECRET],
      final: false,
    });
    const second = nextTaskOutput({
      output: first.output,
      slice: slice(`${SECRET.slice(8)} done\n`),
      secrets: [SECRET],
      final: false,
    });

    expect(first.chunks).toStrictEqual([{ cursor: 1, content: "token=" }]);
    expect(first.output.carry).toBe(SECRET.slice(0, 8));
    expect(second.chunks).toStrictEqual([{ cursor: 2, content: "[Redacted] done\n" }]);
    expect(second.output.offset).toBe(Buffer.byteLength(`token=${SECRET} done\n`));
  });

  it("releases the held back text on the final read", () => {
    const held = nextTaskOutput({
      output: emptyTaskOutput("/tmp/task.output"),
      slice: slice("tail hello-"),
      secrets: [SECRET],
      final: false,
    });
    const released = nextTaskOutput({
      output: held.output,
      slice: slice(""),
      secrets: [SECRET],
      final: true,
    });

    expect(held.chunks).toStrictEqual([{ cursor: 1, content: "tail " }]);
    expect(released.chunks).toStrictEqual([{ cursor: 2, content: "hello-" }]);
  });

  it("stores at most the limit and then one truncation marker", () => {
    const nearlyFull = {
      ...emptyTaskOutput("/tmp/task.output"),
      storedBytes: HARNESS_TASK_OUTPUT_LIMIT - 4,
      nextCursor: 7,
    };

    const next = nextTaskOutput({
      output: nearlyFull,
      slice: slice("abcdefgh"),
      secrets: [],
      final: false,
    });

    expect(next.chunks).toStrictEqual([
      { cursor: 7, content: "abcd" },
      { cursor: 8, content: HARNESS_TASK_OUTPUT_TRUNCATED },
    ]);
    expect(next.output).toMatchObject({ truncated: true, storedBytes: HARNESS_TASK_OUTPUT_LIMIT });
  });

  it("drops NUL characters the database cannot store", () => {
    const next = nextTaskOutput({
      output: emptyTaskOutput("/tmp/task.output"),
      slice: slice("a\u0000b"),
      secrets: [],
      final: false,
    });

    expect(next.chunks).toStrictEqual([{ cursor: 1, content: "ab" }]);
    expect(next.output.offset).toBe(3);
  });
});
