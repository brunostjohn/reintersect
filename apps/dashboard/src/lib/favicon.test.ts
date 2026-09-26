import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { faviconUrl, hostnameOf } from "./favicon";

describe("faviconUrl", () => {
  it("builds a 64px favicon URL for the encoded hostname", () => {
    expect(faviconUrl("example.com")).toBe(
      "https://www.google.com/s2/favicons?domain=example.com&sz=64",
    );
  });
});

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
