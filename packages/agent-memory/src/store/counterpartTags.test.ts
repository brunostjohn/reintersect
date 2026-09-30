import { describe, expect, it } from "vitest";
import {
  COUNTERPART_TAGS,
  counterpartPromisesOnlyFor,
  WITHOUT_COUNTERPART_TAGS_WHERE,
  withoutMemoryTags,
} from "./counterpartTags";

describe("withoutMemoryTags", () => {
  it("keeps untagged rows and every tag outside the list", () => {
    expect(withoutMemoryTags(["call_note", "told_counterpart"])).toStrictEqual({
      OR: [{ tag: null }, { tag: { notIn: ["call_note", "told_counterpart"] } }],
    });
  });

  it("drops all three counterpart tags by default", () => {
    expect(COUNTERPART_TAGS).toStrictEqual([
      "counterpart_promise",
      "counterpart_fact",
      "told_counterpart",
    ]);
    expect(WITHOUT_COUNTERPART_TAGS_WHERE).toStrictEqual({
      OR: [{ tag: null }, { tag: { notIn: [...COUNTERPART_TAGS] } }],
    });
  });
});

describe("counterpartPromisesOnlyFor", () => {
  it("lets a counterpart promise through only for the member who organised its call", () => {
    expect(counterpartPromisesOnlyFor("member_bruno")).toStrictEqual({
      OR: [
        { tag: null },
        { tag: { not: "counterpart_promise" } },
        { provenance: { some: { sourceKind: "call", call: { createdById: "member_bruno" } } } },
      ],
    });
  });
});
