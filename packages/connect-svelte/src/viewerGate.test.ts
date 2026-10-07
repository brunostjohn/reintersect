import type { ViewGate } from "./types";
import { describe, expect, it } from "vitest";
import { viewerGateCopy, viewerGateState } from "./viewerGate";

const SLACK_GATE: ViewGate = {
  hostWorkspaceName: "Acme",
  hostWorkspaceLogoUrl: null,
  provider: "slack",
  state: "open",
};

const DISCORD_GATE: ViewGate = { ...SLACK_GATE, provider: "discord" };

describe("viewerGateCopy", () => {
  it("asks a new reader to sign in with the channel's own provider", () => {
    expect(viewerGateCopy({ gate: SLACK_GATE, outcome: { kind: "signIn" } })).toEqual({
      title: "Sign in to read what Acme shared",
      body: "Only people in the Slack channel can open it. Sign in so Reintersect can check.",
      action: "Sign in with Slack",
    });
    expect(viewerGateCopy({ gate: DISCORD_GATE, outcome: { kind: "signIn" } }).action).toBe(
      "Sign in with Discord",
    );
  });

  it("names the account that isn't in the channel and offers another one", () => {
    const copy = viewerGateCopy({
      gate: SLACK_GATE,
      outcome: { kind: "notMember", displayName: "Aaron Boodman" },
    });

    expect(copy.title).toBe("Aaron Boodman isn't in this channel");
    expect(copy.action).toBe("Use another account");
    expect(
      viewerGateCopy({ gate: SLACK_GATE, outcome: { kind: "notMember", displayName: null } }).title,
    ).toBe("This account isn't in the channel");
  });

  it("asks a reader to come back while the member list loads", () => {
    expect(viewerGateCopy({ gate: DISCORD_GATE, outcome: { kind: "pending" } })).toMatchObject({
      title: "Still checking who's in the channel",
      action: "Try again",
    });
  });

  it("offers the provider again after a failed sign-in", () => {
    expect(viewerGateCopy({ gate: DISCORD_GATE, outcome: { kind: "failed" } })).toEqual({
      title: "Couldn't sign you in",
      body: "Discord didn't finish signing you in. Try again.",
      action: "Sign in with Discord",
    });
  });

  it("offers no sign-in on a replaced link, whatever the outcome", () => {
    const rotated = { ...SLACK_GATE, state: "rotated" } as const;

    expect(viewerGateCopy({ gate: rotated, outcome: { kind: "failed" } }).action).toBeNull();
    expect(viewerGateState({ gate: rotated, outcome: { kind: "failed" } })).toBe("rotated");
    expect(viewerGateState({ gate: SLACK_GATE, outcome: { kind: "pending" } })).toBe("pending");
  });
});
