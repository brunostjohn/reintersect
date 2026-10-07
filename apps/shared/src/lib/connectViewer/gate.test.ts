import { ViewerRequestError } from "@reintersect/connect-svelte/failure";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { authGateOutcome, queryGateOutcome } from "./gate";

const search = (params: Record<string, string>) => new URLSearchParams(params);

describe("authGateOutcome", () => {
  it("offers sign-in when the provider sent no outcome", () => {
    expect(authGateOutcome(search({}), Option.none())).toEqual({ kind: "signIn" });
  });

  it("names the account that isn't in the channel only from what the server kept", () => {
    expect(authGateOutcome(search({ gate: "not_member" }), Option.some("Aaron Boodman"))).toEqual({
      kind: "notMember",
      displayName: "Aaron Boodman",
    });
    expect(authGateOutcome(search({ gate: "not_member", as: "Mallory" }), Option.none())).toEqual({
      kind: "notMember",
      displayName: null,
    });
  });

  it("reads a pending roster and a failed sign-in", () => {
    expect(authGateOutcome(search({ gate: "pending" }), Option.none())).toEqual({
      kind: "pending",
    });
    expect(authGateOutcome(search({ gate: "failed" }), Option.none())).toEqual({ kind: "failed" });
  });

  it("treats an unknown outcome as a fresh sign-in", () => {
    expect(authGateOutcome(search({ gate: "granted" }), Option.none())).toEqual({
      kind: "signIn",
    });
  });
});

describe("queryGateOutcome", () => {
  const signIn = new ViewerRequestError({ status: 401, reason: "ConnectViewSignInRequiredError" });
  const notMember = new ViewerRequestError({
    status: 403,
    reason: "ConnectViewNotOnRosterError",
    displayName: "Aaron Boodman",
  });

  it("is null when no query asked for a session", () => {
    expect(queryGateOutcome([{ data: {}, error: null }])).toBeNull();
    expect(
      queryGateOutcome([
        { data: undefined, error: new ViewerRequestError({ status: 503, reason: null }) },
      ]),
    ).toBeNull();
  });

  it("names who left the channel ahead of a plain sign-in", () => {
    expect(
      queryGateOutcome([
        { data: undefined, error: signIn },
        { data: undefined, error: notMember },
      ]),
    ).toEqual({ kind: "notMember", displayName: "Aaron Boodman" });
    expect(queryGateOutcome([{ data: undefined, error: signIn }])).toEqual({ kind: "signIn" });
  });
});
