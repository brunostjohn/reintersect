import { Array, Either, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  REINTERSECT_APP_CHECK_TREES_MAX,
  ReintersectAppCheckTreesPayloadSchema,
} from "./checkTrees";
import {
  REINTERSECT_APP_JSON_SCHEMA_BUDGET,
  REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET,
} from "./manifestJsonSchema";

const decode = Schema.decodeUnknownEither(ReintersectAppCheckTreesPayloadSchema);

const tree = (text: string) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Status" },
  content: [{ type: "uiText", content: [{ type: "text", text }] }],
});

const nested = (depth: number) =>
  Array.reduce(Array.range(1, depth), {}, (inner: object) => ({ inner }));

describe("ReintersectAppCheckTreesPayloadSchema", () => {
  it("accepts keyed JSON trees, including ones the validator will reject", () => {
    const payload = {
      trees: [
        { key: "0", tree: tree("Shipped") },
        { key: "1", tree: { type: "uiMarquee", attrs: { speed: 3 } } },
      ],
    };

    expect(decode(payload)).toStrictEqual(Either.right(payload));
  });

  it("rejects values that are not JSON", () => {
    expect(Either.isLeft(decode({ trees: [{ key: "0", tree: { value: Number.NaN } }] }))).toBe(
      true,
    );
    expect(Either.isLeft(decode({ trees: [{ key: "0", tree: { value: () => 1 } }] }))).toBe(true);
  });

  it("bounds each tree, the batch and its keys", () => {
    const halfBatch = "x".repeat(REINTERSECT_APP_JSON_SCHEMA_BUDGET.bytes - 1024);
    const batchKeys = Math.ceil(
      REINTERSECT_APP_MANIFEST_JSON_SCHEMA_BUDGET.bytes / halfBatch.length,
    );

    expect(
      Either.isLeft(
        decode({
          trees: [{ key: "0", tree: tree("x".repeat(REINTERSECT_APP_JSON_SCHEMA_BUDGET.bytes)) }],
        }),
      ),
    ).toBe(true);
    expect(Either.isLeft(decode({ trees: [{ key: "0", tree: nested(80) }] }))).toBe(true);
    expect(Either.isRight(decode({ trees: [{ key: "0", tree: nested(40) }] }))).toBe(true);
    expect(
      Either.isLeft(
        decode({
          trees: Array.makeBy(batchKeys, (index) => ({
            key: String(index),
            tree: tree(halfBatch),
          })),
        }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decode({
          trees: Array.makeBy(REINTERSECT_APP_CHECK_TREES_MAX + 1, (index) => ({
            key: String(index),
            tree: tree("Shipped"),
          })),
        }),
      ),
    ).toBe(true);
    expect(
      Either.isLeft(
        decode({
          trees: [
            { key: "same", tree: tree("One") },
            { key: "same", tree: tree("Two") },
          ],
        }),
      ),
    ).toBe(true);
    expect(Either.isLeft(decode({ trees: [] }))).toBe(true);
  });
});
