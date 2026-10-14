import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { pairFromMembers, parsePairKey } from "./pair.ts";

describe("pairFromMembers", () => {
  it("sorts the members so both sides share one key", () => {
    expect(pairFromMembers("mem_kai", "mem_ana", "org_1")).toStrictEqual(
      pairFromMembers("mem_ana", "mem_kai", "org_1"),
    );
    expect(pairFromMembers("mem_kai", "mem_ana", "org_1").pairKey).toBe("mem_ana:mem_kai");
  });
});

describe("parsePairKey", () => {
  it("reads a sorted key", () => {
    expect(parsePairKey("mem_ana:mem_kai")).toStrictEqual(
      Option.some({ memberAId: "mem_ana", memberBId: "mem_kai" }),
    );
  });

  it.each(["", "mem_ana", "mem_kai:mem_ana", "mem_ana:mem_ana", ":mem_kai", "a:b:c"])(
    "rejects %j",
    (key) => {
      expect(parsePairKey(key)).toStrictEqual(Option.none());
    },
  );
});
