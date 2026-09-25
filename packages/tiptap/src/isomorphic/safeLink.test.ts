import { describe, expect, it } from "vitest";
import { isSafeLinkHref } from "./safeLink";

describe("isSafeLinkHref", () => {
  it("accepts http, https and mailto links", () => {
    expect(isSafeLinkHref("http://example.com")).toBe(true);
    expect(isSafeLinkHref(" https://example.com/a?b=c ")).toBe(true);
    expect(isSafeLinkHref("mailto:ada@example.com")).toBe(true);
  });

  it("rejects other schemes and relative links", () => {
    expect(isSafeLinkHref("javascript:alert(1)")).toBe(false);
    expect(isSafeLinkHref("JavaScript:alert(1)")).toBe(false);
    expect(isSafeLinkHref("data:text/html,x")).toBe(false);
    expect(isSafeLinkHref("/relative")).toBe(false);
    expect(isSafeLinkHref("//example.com")).toBe(false);
  });
});
