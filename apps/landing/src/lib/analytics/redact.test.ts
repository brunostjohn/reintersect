import type { CaptureResult } from "posthog-js";
import { describe, expect, it } from "vitest";
import { redactInviteCodes } from "./redact";

const result = (overrides: Partial<CaptureResult>): CaptureResult => ({
  uuid: "event-1",
  event: "$pageview",
  properties: {},
  ...overrides,
});

describe("invite code redaction", () => {
  it("strips code and ref from the page URL properties and keeps the rest of the query", () => {
    const redacted = redactInviteCodes(
      result({
        properties: {
          $current_url: "https://reintersect.com/?code=SECRET&utm_source=x#faq",
          $referrer: "https://reintersect.com/about?ref=SECRET",
          $pathname: "/",
          $session_entry_url: "https://reintersect.com/?ref=SECRET&code=OTHER",
        },
      }),
    );

    expect(redacted?.properties).toEqual({
      $current_url: "https://reintersect.com/?utm_source=x#faq",
      $referrer: "https://reintersect.com/about",
      $pathname: "/",
      $session_entry_url: "https://reintersect.com/",
    });
  });

  it("strips the code forwarded into an autocaptured link", () => {
    const redacted = redactInviteCodes(
      result({
        event: "$autocapture",
        properties: {
          $elements_chain:
            'a.cta-button:attr__href="https://app.reintersect.com/auth?code=SECRET&utm_medium=y"nth-child="1"',
        },
      }),
    );

    expect(redacted?.properties.$elements_chain).toBe(
      'a.cta-button:attr__href="https://app.reintersect.com/auth?utm_medium=y"nth-child="1"',
    );
  });

  it("redacts the person properties set alongside the event", () => {
    const redacted = redactInviteCodes(
      result({
        $set: { $current_url: "https://reintersect.com/?code=SECRET" },
        $set_once: { $initial_current_url: "https://reintersect.com/?ref=SECRET" },
      }),
    );

    expect(redacted?.$set).toEqual({ $current_url: "https://reintersect.com/" });
    expect(redacted?.$set_once).toEqual({ $initial_current_url: "https://reintersect.com/" });
  });

  it("leaves values without invite parameters and recording snapshots untouched", () => {
    const snapshot = [{ href: "https://reintersect.com/?code=SECRET" }];
    const redacted = redactInviteCodes(
      result({
        event: "$snapshot",
        properties: {
          $current_url: "https://reintersect.com/compare/slack?utm_source=x",
          $referrer: "$direct",
          $snapshot_data: snapshot,
        },
      }),
    );

    expect(redacted?.properties).toEqual({
      $current_url: "https://reintersect.com/compare/slack?utm_source=x",
      $referrer: "$direct",
      $snapshot_data: snapshot,
    });
  });

  it("passes a dropped event through", () => {
    expect(redactInviteCodes(null)).toBeNull();
  });
});
