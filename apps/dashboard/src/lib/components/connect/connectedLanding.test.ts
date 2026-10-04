import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  convertedCircleSlug,
  hasConnectedWelcome,
  withConnectedWelcome,
  withoutConnectedWelcome,
} from "$lib/components/connect/connectedLanding";

describe("convertedCircleSlug", () => {
  it("picks the newest circle joined as a Reintersect peer", () => {
    expect(
      convertedCircleSlug([
        { slug: "hosted", connectPeer: { role: "host", kind: "reintersect" } },
        { slug: "older", connectPeer: { role: "peer", kind: "reintersect" } },
        { slug: "acme", connectPeer: { role: "peer", kind: "reintersect" } },
        { slug: "plain" },
      ]),
    ).toEqual(Option.some("acme"));
  });

  it("finds nothing until the peer circle syncs", () => {
    expect(convertedCircleSlug([])).toEqual(Option.none());
    expect(
      convertedCircleSlug([{ slug: "hosted", connectPeer: { role: "host", kind: "reintersect" } }]),
    ).toEqual(Option.none());
  });
});

describe("connected welcome parameter", () => {
  it("adds, detects and removes the one-shot parameter", () => {
    const landed = new URL(withConnectedWelcome("/circles/acme"), "https://app.test");

    expect(landed.pathname).toBe("/circles/acme");
    expect(hasConnectedWelcome(landed)).toBe(true);
    expect(hasConnectedWelcome(withoutConnectedWelcome(landed))).toBe(false);
  });

  it("keeps other parameters when dismissing", () => {
    const url = new URL("https://app.test/circles/acme?connected=1&view=all");

    expect(withoutConnectedWelcome(url).search).toBe("?view=all");
  });
});
