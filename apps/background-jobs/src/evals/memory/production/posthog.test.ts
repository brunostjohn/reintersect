import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet } from "effect";
import { PRODUCTION_PAYLOAD_FRAMING } from "#evals/memory/production/payload";
import {
  advanceMetadataCursor,
  isSafeTraceId,
  productionEventFilter,
  productionPayloadQuery,
} from "#evals/memory/production/posthog";

const row = (traceId: string, atMs: number) =>
  [traceId, atMs, "coding_session", "openai/gpt-5.6-terra", "v1", 0.01, 1000, 50, 0] as const;

const fullPage = (startMs: number, lastId: string) =>
  Array.makeBy(1000, (index) =>
    index === 999 ? row(lastId, startMs + 999) : row(`t${startMs + index}`, startMs + index),
  );

describe("advanceMetadataCursor", () => {
  it("moves the keyset cursor to the last timestamp and remembers the ids seen there", () => {
    const cursor = advanceMetadataCursor({
      cursor: { cursorMs: 0, seenAtCursor: HashSet.empty(), done: false, rows: [] },
      page: fullPage(0, "edge"),
    });

    expect(cursor.cursorMs).toBe(999);
    expect(HashSet.has(cursor.seenAtCursor, "edge")).toBe(true);
    expect(cursor.done).toBe(false);
    expect(cursor.rows).toHaveLength(1000);
  });

  it("drops the rows a timestamp-inclusive page repeats and stops on a short page", () => {
    const cursor = advanceMetadataCursor({
      cursor: {
        cursorMs: 999,
        seenAtCursor: HashSet.make("edge"),
        done: false,
        rows: [],
      },
      page: [row("edge", 999), row("next", 1000)],
    });

    expect(Array.map(cursor.rows, ([traceId]) => traceId)).toStrictEqual(["next"]);
    expect(cursor.done).toBe(true);
  });

  it("stops rather than loops when a full page holds nothing new", () => {
    const repeated = Array.makeBy(1000, () => row("same", 5));
    const cursor = advanceMetadataCursor({
      cursor: { cursorMs: 5, seenAtCursor: HashSet.make("same"), done: false, rows: [] },
      page: repeated,
    });

    expect(cursor.done).toBe(true);
  });
});

describe("productionPayloadQuery", () => {
  it("returns only the text after the framing sentence and anchors on trace ids", () => {
    const query = productionPayloadQuery(["abc123", "def456"]);

    expect(query).toContain(`+ ${PRODUCTION_PAYLOAD_FRAMING.length}`);
    expect(query).toContain("trace_id IN ('abc123', 'def456')");
    expect(query).toContain("span_name = 'memory_extraction_initial'");
  });

  it("joins every text part of the prompt, since the payload follows the cached instructions part", () => {
    const query = productionPayloadQuery(["abc123"]);

    expect(query).toContain(
      "arrayStringConcat(arrayMap(part -> JSONExtractString(part, 'text'), JSONExtractArrayRaw(coalesce(input, '[]'), 1, 'content')), '')",
    );
    expect(query).not.toContain("'content', 1, 'text'");
  });

  it("never interpolates a trace id that could break out of the string literal", () => {
    expect(isSafeTraceId("abc123")).toBe(true);
    expect(isSafeTraceId("x' OR 1=1 --")).toBe(false);
    expect(productionPayloadQuery(["ok1", "x' OR 1=1 --"])).not.toContain("OR 1=1");
  });
});

describe("productionEventFilter", () => {
  it("bounds every events query by timestamp and keeps repair and subscription calls out", () => {
    const filter = productionEventFilter({ startMs: 1000, endMs: 2000 });

    expect(filter).toContain("timestamp >= fromUnixTimestamp64Milli(1000)");
    expect(filter).toContain("timestamp < fromUnixTimestamp64Milli(2000)");
    expect(filter).toContain("properties.memory_call = 'initial'");
    expect(filter).toContain("properties.billing = 'provider'");
  });
});
