import { describe, expect, it, vi } from "vitest";
import { agentCallLink, isStandaloneLink } from "./agentCallLinks";

vi.mock("$lib/constants", () => ({
  DASHBOARD_URL: "https://preview.reintersect.test",
  SHARE_URL: "https://shared.preview.reintersect.test",
}));

const RECAP = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";

const TOKEN = "N01MfVlgN4haVNtZwBffueq9_ERHNfz5iSJj7NRlVU6";

describe("agentCallLink", () => {
  it("reads a recap link as a call chip that keeps its moment", () => {
    expect(agentCallLink(`${RECAP}?segment=12`)).toStrictEqual({
      kind: "app",
      attrs: {
        provider: "reintersect",
        identifier: "call:call_1",
        url: `${RECAP}?segment=12`,
        title: null,
      },
    });
  });

  it("reads a recap link on the dashboard's own origin", () => {
    expect(
      agentCallLink(
        "https://preview.reintersect.test/circles/eng/conversation/post_1/call/call_1/summary",
      ),
    ).toMatchObject({ kind: "app", attrs: { identifier: "call:call_1" } });
  });

  it("leaves a share link, on any share origin, for a lookup", () => {
    const hosted = `https://shared.reintersect.com/call/${TOKEN}?message=m1`;
    const local = `https://shared.preview.reintersect.test/call/${TOKEN}`;

    expect(agentCallLink(hosted)).toStrictEqual({ kind: "share", href: hosted });
    expect(agentCallLink(local)).toStrictEqual({ kind: "share", href: local });
  });

  it("leaves conversations and other sites as ordinary links", () => {
    expect(
      agentCallLink("https://app.reintersect.com/circles/eng/conversation/post_1"),
    ).toBeUndefined();
    expect(agentCallLink("https://example.com/call/1")).toBeUndefined();
  });
});

describe("isStandaloneLink", () => {
  it("knows a link that sits alone on its own line", () => {
    const link = `[Pricing review](${RECAP})`;

    expect(isStandaloneLink(`We covered it.\n\n  ${link}\n`, link)).toBe(true);
    expect(isStandaloneLink(`See ${link} for more.`, link)).toBe(false);
    expect(isStandaloneLink(`- ${link}`, link)).toBe(false);
  });
});
