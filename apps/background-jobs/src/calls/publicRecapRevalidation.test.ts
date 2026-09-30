import { describe, expect, it } from "@effect/vitest";
import { publicRecapRevalidationUrls, publicRsvpRevalidationUrls } from "./publicRecapRevalidation";

describe("publicRecapRevalidationUrls", () => {
  it("lists the page, its SvelteKit data route and its sharing image", () => {
    expect(
      publicRecapRevalidationUrls({ origin: "https://shared.reintersect.com", token: "tok_en-1" }),
    ).toStrictEqual([
      { kind: "page", url: "https://shared.reintersect.com/call/tok_en-1" },
      { kind: "data", url: "https://shared.reintersect.com/call/tok_en-1/__data.json" },
      { kind: "image", url: "https://shared.reintersect.com/call/tok_en-1/og.png" },
    ]);
  });

  it("keeps a stack origin's port", () => {
    expect(
      publicRecapRevalidationUrls({
        origin: "https://shared.feature-a1b2c3.reintersect.local:1355",
        token: "abc",
      }).map(({ url }) => url),
    ).toStrictEqual([
      "https://shared.feature-a1b2c3.reintersect.local:1355/call/abc",
      "https://shared.feature-a1b2c3.reintersect.local:1355/call/abc/__data.json",
      "https://shared.feature-a1b2c3.reintersect.local:1355/call/abc/og.png",
    ]);
  });
});

describe("publicRsvpRevalidationUrls", () => {
  it("lists the invite page, its data route and its sharing image", () => {
    expect(
      publicRsvpRevalidationUrls({ origin: "https://shared.reintersect.com", token: "inv_ite-1" }),
    ).toStrictEqual([
      { kind: "page", url: "https://shared.reintersect.com/rsvp/inv_ite-1" },
      { kind: "data", url: "https://shared.reintersect.com/rsvp/inv_ite-1/__data.json" },
      { kind: "image", url: "https://shared.reintersect.com/rsvp/inv_ite-1/og.png" },
    ]);
  });
});
