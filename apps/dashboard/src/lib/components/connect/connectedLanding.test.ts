import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  convertedCircleSlug,
  hasConnectedWelcome,
  withConnectedWelcome,
  withoutConnectedWelcome,
} from "$lib/components/connect/connectedLanding";

const peer = (connectionId: string) => ({ role: "peer", kind: "reintersect", connectionId });

describe("convertedCircleSlug", () => {
  it("picks the first circle joined as a Reintersect peer without an invite connection", () => {
    expect(
      convertedCircleSlug(
        [
          { slug: "hosted", connectPeer: { ...peer("c1"), role: "host" } },
          { slug: "plain" },
          { slug: "acme", connectPeer: peer("c2") },
          { slug: "reintersect", connectPeer: peer("home") },
        ],
        Option.none(),
      ),
    ).toEqual(Option.some("acme"));
  });

  it("picks the circle of the invite's connection over any other peer circle", () => {
    expect(
      convertedCircleSlug(
        [
          { slug: "reintersect", connectPeer: peer("home") },
          { slug: "acme", connectPeer: peer("invited") },
        ],
        Option.some("invited"),
      ),
    ).toEqual(Option.some("acme"));
  });

  it("finds nothing until the peer circle syncs", () => {
    expect(convertedCircleSlug([], Option.none())).toEqual(Option.none());
    expect(
      convertedCircleSlug(
        [{ slug: "hosted", connectPeer: { ...peer("c1"), role: "host" } }],
        Option.none(),
      ),
    ).toEqual(Option.none());
    expect(
      convertedCircleSlug(
        [{ slug: "reintersect", connectPeer: peer("home") }],
        Option.some("invited"),
      ),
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
