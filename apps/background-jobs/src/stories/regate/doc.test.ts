import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate } from "@reintersect/effect/schema";
import {
  bulletList,
  listItem,
  paragraph,
  storyDocJson,
  text,
} from "@reintersect/story-doc/testing";
import { HashMap, Option } from "effect";
import { outermostBlocks, regateWriteId } from "./doc.ts";

describe("outermostBlocks", () => {
  it("maps every block to the top-level block that holds it", () => {
    const outermost = outermostBlocks(
      storyDocJson(
        "Launch",
        paragraph("p1", text("Alone.")),
        bulletList("l1", listItem("li1", paragraph("lp1", text("Nested.")))),
      ),
    );

    expect(HashMap.get(outermost, "p1")).toStrictEqual(Option.some("p1"));
    expect(HashMap.get(outermost, "li1")).toStrictEqual(Option.some("l1"));
    expect(HashMap.get(outermost, "lp1")).toStrictEqual(Option.some("l1"));
    expect(HashMap.get(outermost, "missing")).toStrictEqual(Option.none());
  });
});

describe("regateWriteId", () => {
  const options = {
    storyId: "story-1",
    requestKey: "request-1",
    step: "gate" as const,
    gate: circleStoryGate("team-c"),
    blockIds: ["p2", "p1"],
  };

  it("is stable for one story, request, step, gate and block set in any order", () => {
    expect(regateWriteId(options)).toMatch(/^regate:story-1:request-1:[0-9a-f]{32}$/);
    expect(regateWriteId(options)).toBe(
      regateWriteId({ ...options, blockIds: ["p1", "p2", "p1"] }),
    );
  });

  it("changes when a retry of the same request gates a different block set", () => {
    expect(regateWriteId({ ...options, blockIds: ["p1", "p2", "p3"] })).not.toBe(
      regateWriteId(options),
    );
    expect(regateWriteId({ ...options, step: "outer" })).not.toBe(regateWriteId(options));
    expect(regateWriteId({ ...options, gate: circleStoryGate("team-d") })).not.toBe(
      regateWriteId(options),
    );
  });
});
