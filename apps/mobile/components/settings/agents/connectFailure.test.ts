/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { toConnectFailure } from "./connectFailure";

const FALLBACK = "Fallback copy";

describe("toConnectFailure", () => {
  it("names the member who already connected the account and stops the flow", () => {
    expect(
      toConnectFailure(
        { _tag: "ModelAccountConnectedPersonallyError", memberName: "Mia" },
        FALLBACK,
      ),
    ).toEqual({ message: "Already connected by Mia. Ask them to share it.", terminal: true });
  });

  it("explains the workspace limit and stops the flow", () => {
    expect(
      toConnectFailure({ _tag: "WorkspaceModelAccountLimitError", limit: 10 }, FALLBACK),
    ).toEqual({ message: "A workspace can have up to 10 subscriptions.", terminal: true });
  });

  it("keeps a bad code recoverable in place", () => {
    expect(toConnectFailure({ _tag: "ModelOauthInvalidGrant" }, FALLBACK).terminal).toBe(false);
    expect(toConnectFailure({ _tag: "ModelOauthProviderUnreachable" }, FALLBACK).terminal).toBe(
      false,
    );
  });

  it("ends the flow when the provider rejects the code or the session expires", () => {
    expect(toConnectFailure({ _tag: "ModelOauthGrantRejected" }, FALLBACK).terminal).toBe(true);
    expect(toConnectFailure({ _tag: "ModelOauthSessionExpired" }, FALLBACK).terminal).toBe(true);
  });

  it("falls back for unknown tags and untagged errors", () => {
    expect(toConnectFailure({ _tag: "UnauthorizedError" }, FALLBACK)).toEqual({
      message: FALLBACK,
      terminal: false,
    });
    expect(toConnectFailure(new Error("network"), FALLBACK)).toEqual({
      message: FALLBACK,
      terminal: false,
    });
  });
});
