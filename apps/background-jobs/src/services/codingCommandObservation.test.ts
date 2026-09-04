import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { observeCommandFiles } from "./codingCommandObservation";

const frame = (stream: "stdout" | "stderr", content: string) =>
  `${JSON.stringify({ stream, data: Buffer.from(content).toString("base64") })}\n`;

describe("observeCommandFiles", () => {
  it.effect("returns no output while command files are empty", () =>
    Effect.gen(function* () {
      const observation = yield* observeCommandFiles({
        cursor: 0,
        output: Buffer.alloc(0),
        status: null,
      });

      expect(observation).toStrictEqual({ cursor: 0, chunks: [], status: null });
    }),
  );

  it.effect("preserves interleaved output and byte cursors", () =>
    Effect.gen(function* () {
      const stdout = frame("stdout", "héllo\n");
      const stderr = frame("stderr", "warning\n");
      const observation = yield* observeCommandFiles({
        cursor: 0,
        output: Buffer.from(`${stdout}${stderr}`),
        status: null,
      });

      expect(observation.chunks).toStrictEqual([
        { cursor: Buffer.byteLength(stdout), stream: "Stdout", content: "héllo\n" },
        {
          cursor: Buffer.byteLength(stdout) + Buffer.byteLength(stderr),
          stream: "Stderr",
          content: "warning\n",
        },
      ]);
      expect(observation.cursor).toBe(Buffer.byteLength(stdout) + Buffer.byteLength(stderr));
    }),
  );

  it.effect("withholds an incomplete trailing frame", () =>
    Effect.gen(function* () {
      const complete = frame("stdout", "ready\n");
      const partial = frame("stderr", "later\n").slice(0, -1);
      const observation = yield* observeCommandFiles({
        cursor: 0,
        output: Buffer.from(`${complete}${partial}`),
        status: null,
      });

      expect(observation.cursor).toBe(Buffer.byteLength(complete));
      expect(observation.chunks).toStrictEqual([
        { cursor: Buffer.byteLength(complete), stream: "Stdout", content: "ready\n" },
      ]);
    }),
  );

  it.effect("advances past empty lines without desyncing the cursor", () =>
    Effect.gen(function* () {
      const first = frame("stdout", "one\n");
      const second = frame("stdout", "two\n");
      const observation = yield* observeCommandFiles({
        cursor: 0,
        output: Buffer.from(`${first}\n${second}`),
        status: null,
      });

      expect(observation.cursor).toBe(Buffer.byteLength(first) + 1 + Buffer.byteLength(second));
      expect(observation.chunks).toStrictEqual([
        { cursor: Buffer.byteLength(first), stream: "Stdout", content: "one\n" },
        {
          cursor: Buffer.byteLength(first) + 1 + Buffer.byteLength(second),
          stream: "Stdout",
          content: "two\n",
        },
      ]);
    }),
  );

  it.effect("skips a malformed line while still advancing past it", () =>
    Effect.gen(function* () {
      const malformed = "not-json\n";
      const trailing = frame("stderr", "kept\n");
      const observation = yield* observeCommandFiles({
        cursor: 0,
        output: Buffer.from(`${malformed}${trailing}`),
        status: null,
      });

      expect(observation.cursor).toBe(Buffer.byteLength(malformed) + Buffer.byteLength(trailing));
      expect(observation.chunks).toStrictEqual([
        {
          cursor: Buffer.byteLength(malformed) + Buffer.byteLength(trailing),
          stream: "Stderr",
          content: "kept\n",
        },
      ]);
    }),
  );

  it.effect("slices an output buffer that already starts at the cursor", () =>
    Effect.gen(function* () {
      const consumed = frame("stdout", "before\n");
      const remaining = frame("stderr", "after\n");
      const cursor = Buffer.byteLength(consumed);
      const observation = yield* observeCommandFiles({
        cursor,
        output: Buffer.from(remaining),
        outputOffset: cursor,
        status: null,
      });

      expect(observation.cursor).toBe(cursor + Buffer.byteLength(remaining));
      expect(observation.chunks).toStrictEqual([
        {
          cursor: cursor + Buffer.byteLength(remaining),
          stream: "Stderr",
          content: "after\n",
        },
      ]);
    }),
  );

  it.effect("resumes from a byte cursor and decodes terminal status", () =>
    Effect.gen(function* () {
      const consumed = frame("stdout", "before\n");
      const remaining = frame("stderr", "after\n");
      const observation = yield* observeCommandFiles({
        cursor: Buffer.byteLength(consumed),
        output: Buffer.from(`${consumed}${remaining}`),
        status: JSON.stringify({ exitCode: 1, signal: null }),
      });

      expect(observation).toStrictEqual({
        cursor: Buffer.byteLength(consumed) + Buffer.byteLength(remaining),
        chunks: [
          {
            cursor: Buffer.byteLength(consumed) + Buffer.byteLength(remaining),
            stream: "Stderr",
            content: "after\n",
          },
        ],
        status: { exitCode: 1, outputLimitExceeded: false, signal: null },
      });
    }),
  );
});
