// @vitest-environment jsdom

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import { describe, expect, it, vi } from "vitest";
import { referenceNavigationDetails } from "./presentation";

vi.mock("@reintersect/ui", () => ({}));

const RECAP = "https://app.reintersect.com/circles/eng/conversation/post_1/call/call_1/summary";

const call: ExternalReferenceDetails = {
  provider: "reintersect",
  kind: "call",
  access: "full",
  identifier: "call_1",
  url: RECAP,
  title: "Pricing review",
  description: null,
  postId: "post_1",
  circleId: "circle_1",
};

describe("referenceNavigationDetails", () => {
  it("opens a call chip at the moment or message its node was anchored to", () => {
    expect(referenceNavigationDetails(call, `${RECAP}?segment=12`).url).toBe(
      "/circles/eng/conversation/post_1/call/call_1/summary?segment=12",
    );
    expect(referenceNavigationDetails(call, `${RECAP}?pane=chat&message=m1`).url).toBe(
      "/circles/eng/conversation/post_1/call/call_1/summary?pane=chat&message=m1",
    );
  });

  it("opens the record's page for a node with no anchor", () => {
    expect(referenceNavigationDetails(call, RECAP).url).toBe(
      "/circles/eng/conversation/post_1/call/call_1/summary",
    );
  });
});
