import {
  ModelAccountConnectedPersonallyError,
  WorkspaceModelAccountLimitError,
} from "@reintersect/effect/errors";
import { describe, expect, it } from "vitest";
import {
  ConnectFlowState,
  failureMessage,
  isRecoverableInPlace,
  toConnectFailure,
} from "$lib/components/ui/settings/parts/agents/connect/connectFlow.svelte";

const PASTE_FLOW = {
  _tag: "Paste",
  authoriseUrl: "https://claude.ai/oauth/authorize",
  callback: "ProviderPage",
} as const;

const DEVICE_FLOW = {
  _tag: "Device",
  userCode: "WDJB-XKFQ",
  verificationUrl: "https://auth.openai.com/codex/device",
  intervalSeconds: 5,
  expiresAt: 1_800_000,
} as const;

describe("toConnectFailure", () => {
  it.each([
    ["ModelOauthInvalidGrant", "InvalidGrant"],
    ["ModelOauthGrantRejected", "GrantRejected"],
    ["ModelOauthSessionExpired", "SessionExpired"],
    ["ModelOauthProviderUnreachable", "ProviderUnreachable"],
  ])("maps the %s wire error", (tag, expected) => {
    expect(toConnectFailure({ _tag: tag })._tag).toBe(expected);
  });

  it("carries who already connected the account so the admin knows whom to ask", () => {
    expect(
      toConnectFailure(new ModelAccountConnectedPersonallyError({ memberName: "Mia" })),
    ).toStrictEqual({ _tag: "ConnectedPersonally", memberName: "Mia" });
  });

  it("carries the workspace subscription limit", () => {
    expect(toConnectFailure(new WorkspaceModelAccountLimitError({ limit: 10 }))).toStrictEqual({
      _tag: "LimitReached",
      limit: 10,
    });
  });

  it("treats a refused workspace connection as Unknown", () => {
    expect(toConnectFailure({ _tag: "UnauthorizedError" })._tag).toBe("Unknown");
  });

  it("falls back to Unknown for anything unrecognised", () => {
    expect(toConnectFailure(new Error("boom"))._tag).toBe("Unknown");
    expect(toConnectFailure(undefined)._tag).toBe("Unknown");
    expect(toConnectFailure({ _tag: "SomethingElse" })._tag).toBe("Unknown");
  });
});

describe("isRecoverableInPlace", () => {
  it("lets the user correct a bad paste without restarting", () => {
    expect(isRecoverableInPlace({ _tag: "InvalidGrant" })).toBe(true);
    expect(isRecoverableInPlace({ _tag: "ProviderUnreachable" })).toBe(true);
  });

  it("forces a restart once the authorization itself is spent or gone", () => {
    expect(isRecoverableInPlace({ _tag: "GrantRejected" })).toBe(false);
    expect(isRecoverableInPlace({ _tag: "SessionExpired" })).toBe(false);
  });

  it("blocks when the workspace can't take this account", () => {
    expect(isRecoverableInPlace({ _tag: "ConnectedPersonally", memberName: "Mia" })).toBe(false);
    expect(isRecoverableInPlace({ _tag: "LimitReached", limit: 10 })).toBe(false);
  });
});

describe("ConnectFlowState", () => {
  it("starts a flow at step one", () => {
    const state = new ConnectFlowState();
    state.begun(DEVICE_FLOW);

    expect(state.step).toBe(1);
    expect(state.kind).toBe("Device");
    expect(state.failure).toBeNull();
  });

  it("keeps a correctable failure on the paste step rather than blocking", () => {
    const state = new ConnectFlowState();
    state.begun(PASTE_FLOW);
    state.advance();
    state.fail({ _tag: "ModelOauthInvalidGrant" });

    expect(state.step).toBe(2);
    expect(state.isBlocked).toBe(false);
    expect(state.failure?._tag).toBe("InvalidGrant");
  });

  it("blocks on a spent code so the user is offered a restart", () => {
    const state = new ConnectFlowState();
    state.begun(PASTE_FLOW);
    state.advance();
    state.fail({ _tag: "ModelOauthGrantRejected" });

    expect(state.isBlocked).toBe(true);
  });

  it("names nothing the user cannot have seen when a paste is rejected", () => {
    expect(failureMessage({ _tag: "InvalidGrant" })).toBe(
      "Couldn't read a code out of that. Copy the whole thing again from the tab you opened.",
    );
  });

  it("names the member to ask when the account is already connected personally", () => {
    expect(failureMessage({ _tag: "ConnectedPersonally", memberName: "Mia" })).toBe(
      "Already connected by Mia. Ask them to share it.",
    );
  });

  it("states the workspace subscription limit", () => {
    expect(failureMessage({ _tag: "LimitReached", limit: 10 })).toBe(
      "A workspace can have up to 10 subscriptions.",
    );
  });

  it("blocks on a workspace refusal so the admin sees why", () => {
    const state = new ConnectFlowState();
    state.begun(PASTE_FLOW);
    state.advance();
    state.fail(new ModelAccountConnectedPersonallyError({ memberName: "Mia" }));

    expect(state.isBlocked).toBe(true);
    expect(state.failure).toStrictEqual({ _tag: "ConnectedPersonally", memberName: "Mia" });
  });

  it("asks for the paste flow when the user opts out of the device code", () => {
    const state = new ConnectFlowState();
    state.begun(DEVICE_FLOW);
    state.fallBackToPaste();

    expect(state.preferredFlow).toBe("Paste");
    expect(state.flow).toBeNull();
  });

  it("clears the failure when stepping back", () => {
    const state = new ConnectFlowState();
    state.begun(PASTE_FLOW);
    state.advance();
    state.fail({ _tag: "ModelOauthInvalidGrant" });
    state.back();

    expect(state.step).toBe(1);
    expect(state.failure).toBeNull();
  });

  it("forgets everything on restart except the flow preference", () => {
    const state = new ConnectFlowState();
    state.begun(DEVICE_FLOW);
    state.advance();
    state.fallBackToPaste();
    state.restart();

    expect(state.step).toBe(1);
    expect(state.flow).toBeNull();
    expect(state.preferredFlow).toBe("Paste");
  });
});
