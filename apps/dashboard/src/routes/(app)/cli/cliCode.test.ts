import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { cliUserCodeOf } from "./cliCode";

describe("cliUserCodeOf", () => {
  it("accepts the code in any case, with or without the hyphen", () => {
    expect(cliUserCodeOf("BCDF-GHJK")).toEqual(Option.some("BCDF-GHJK"));
    expect(cliUserCodeOf("bcdfghjk")).toEqual(Option.some("BCDF-GHJK"));
    expect(cliUserCodeOf("  bcdf ghjk ")).toEqual(Option.some("BCDF-GHJK"));
  });

  it("rejects codes that are too short or too long", () => {
    expect(cliUserCodeOf("BCDF-GHJ")).toEqual(Option.none());
    expect(cliUserCodeOf("BCDF-GHJKL")).toEqual(Option.none());
    expect(cliUserCodeOf("")).toEqual(Option.none());
  });
});
