import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  CALL_SUMMARY_MEMORY_ID_MAX_LENGTH,
  type CallSummaryTarget,
  decodeCallSummaryTargetParam,
  encodeCallSummaryTargetParam,
} from "./callSummaryTarget";

const targets: ReadonlyArray<readonly [CallSummaryTarget, string]> = [
  [{ _tag: "overview" }, "overview"],
  [{ _tag: "item", topic: 1, item: 2 }, "item:1.2"],
  [{ _tag: "item", topic: 0, item: 10 }, "item:0.10"],
  [{ _tag: "nextStep", index: 3 }, "next:3"],
  [{ _tag: "debriefLede" }, "lede"],
  [{ _tag: "debriefAnnotation", index: 0 }, "annotation:0"],
  [{ _tag: "debriefCarried", memoryId: "mem_42" }, "carried:mem_42"],
];

describe("call summary target params", () => {
  it("writes each target as a short param and reads it back", () => {
    for (const [target, param] of targets) {
      expect(encodeCallSummaryTargetParam(target)).toBe(param);
      expect(decodeCallSummaryTargetParam(param)).toStrictEqual(Option.some(target));
    }
  });

  it("keeps a carried memory id whole, colons and all", () => {
    expect(decodeCallSummaryTargetParam("carried:a:b")).toStrictEqual(
      Option.some({ _tag: "debriefCarried", memoryId: "a:b" }),
    );
  });

  it("reads nothing from an absent param", () => {
    expect(decodeCallSummaryTargetParam(null)).toStrictEqual(Option.none());
    expect(decodeCallSummaryTargetParam(undefined)).toStrictEqual(Option.none());
    expect(decodeCallSummaryTargetParam("")).toStrictEqual(Option.none());
  });

  it("refuses negative, fractional, padded, oversized and extra-segment params", () => {
    const refused = [
      "item:-1.2",
      "item:1.2.3",
      "item:1",
      "item:1.",
      "item:.2",
      "item:01.2",
      "item:1e2.0",
      "item: 1.2",
      "item:99999999999999999999.1",
      "next:-1",
      "next:1.5",
      "next:3:4",
      "next:",
      "next:+3",
      "annotation:0x1",
      "overview:1",
      "lede:0",
      "Overview",
      "carried:",
      "carried: mem",
      `carried:${"m".repeat(CALL_SUMMARY_MEMORY_ID_MAX_LENGTH + 1)}`,
      "topic:1",
    ];

    for (const param of refused) {
      expect(decodeCallSummaryTargetParam(param)).toStrictEqual(Option.none());
    }
  });
});
