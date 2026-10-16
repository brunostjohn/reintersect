import { describe, expect, it } from "vitest";
import { scrubHexclaveEvent } from "$lib/analytics/hexclaveEvents";

describe("scrubHexclaveEvent", () => {
  it("drops page text from clicks while keeping the selector Hexclave matches on", () => {
    const scrubbed = scrubHexclaveEvent({
      event_type: "$click",
      event_at_ms: 1,
      data: {
        tag_name: "code",
        text: "rei_live_secret",
        selector: 'div.space-y-4 > code[data-testid="api-key"]',
        elements_chain:
          'code:nth-child="1":text="rei_live_secret":attr__data-testid="api-key";div.space-y-4:text="Your new key \\"rei_live_secret\\"":attr__title="Launch plan"',
        x: 10,
      },
    });

    expect(scrubbed.data).toStrictEqual({
      tag_name: "code",
      selector: 'div.space-y-4 > code[data-testid="api-key"]',
      elements_chain: 'code:nth-child="1":attr__data-testid="api-key";div.space-y-4',
      x: 10,
    });
  });

  it("redacts bearer secrets in page views", () => {
    const scrubbed = scrubHexclaveEvent({
      event_type: "$page-view",
      event_at_ms: 1,
      data: {
        url: "https://app.reintersect.com/auth/join/secret-token?code=invite-code&tab=chat",
        path: "/auth/join/secret-token",
        referrer: "https://app.reintersect.com/connect/invite/another-secret",
        title: "Join Reintersect",
      },
    });

    expect(scrubbed).toStrictEqual({
      event_type: "$page-view",
      event_at_ms: 1,
      data: {
        url: "https://app.reintersect.com/auth/join/:token?tab=chat",
        path: "/auth/join/:token",
        referrer: "https://app.reintersect.com/connect/invite/:token",
        title: "Join Reintersect",
      },
    });
  });
});
