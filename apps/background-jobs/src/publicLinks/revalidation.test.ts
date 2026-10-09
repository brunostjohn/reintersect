import { describe, expect, it } from "@effect/vitest";
import { publicLinkRevalidationUrls } from "./revalidation";

const ORIGIN = "https://shared.reintersect.com";
const TOKEN = "A".repeat(43);

describe("publicLinkRevalidationUrls", () => {
  it.each([
    ["post", "post"],
    ["decision", "decision"],
    ["agentChat", "chat"],
  ] as const)(
    "lists the %s page, its data route, its sharing image and its embed",
    (kind, segment) => {
      expect(publicLinkRevalidationUrls({ origin: ORIGIN, kind, token: TOKEN })).toStrictEqual([
        { kind: "page", url: `${ORIGIN}/${segment}/${TOKEN}` },
        { kind: "data", url: `${ORIGIN}/${segment}/${TOKEN}/__data.json` },
        { kind: "image", url: `${ORIGIN}/${segment}/${TOKEN}/og.png` },
        { kind: "embed", url: `${ORIGIN}/embed/${segment}/${TOKEN}` },
      ]);
    },
  );

  it("keeps a stack origin's port", () => {
    expect(
      publicLinkRevalidationUrls({
        origin: "https://shared.feature-a1b2c3.reintersect.local:1355",
        kind: "agentChat",
        token: "abc",
      }).map(({ url }) => url),
    ).toStrictEqual([
      "https://shared.feature-a1b2c3.reintersect.local:1355/chat/abc",
      "https://shared.feature-a1b2c3.reintersect.local:1355/chat/abc/__data.json",
      "https://shared.feature-a1b2c3.reintersect.local:1355/chat/abc/og.png",
      "https://shared.feature-a1b2c3.reintersect.local:1355/embed/chat/abc",
    ]);
  });
});
