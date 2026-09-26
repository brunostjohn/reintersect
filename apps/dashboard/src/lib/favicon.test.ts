import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { hostnameOf } from "./favicon";

describe("hostnameOf", () => {
  it("returns the hostname of a valid URL", () => {
    expect(hostnameOf("https://docs.example.com/path?q=1")).toEqual(
      Option.some("docs.example.com"),
    );
  });

  it("returns none for an unparsable URL", () => {
    expect(hostnameOf("not a url")).toEqual(Option.none());
  });
});
