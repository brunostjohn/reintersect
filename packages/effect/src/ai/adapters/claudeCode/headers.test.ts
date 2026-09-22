import { describe, expect, it } from "vitest";
import { CLAUDE_CODE_USER_AGENT } from "#ai/adapters/claudeCode/constants";
import { buildHeaders } from "#ai/adapters/claudeCode/headers";

const SESSION_ID = "11111111-2222-4333-8444-555555555555";

const build = (init: HeadersInit = {}) =>
  buildHeaders({
    accessToken: "oauth-access-token",
    headers: new Headers(init),
    sessionId: SESSION_ID,
  });

describe("buildHeaders", () => {
  it("keeps provider betas after the pinned baseline, in order and deduplicated", () => {
    const outgoing = build({
      "anthropic-beta": "compact-2026-01-12, oauth-2025-04-20 ,structured-outputs-2025-12-15",
    });

    expect(outgoing.get("anthropic-beta")).toBe(
      "claude-code-20250219,oauth-2025-04-20,compact-2026-01-12,structured-outputs-2025-12-15",
    );
  });

  it("emits the baseline betas when the provider sends none", () => {
    expect(build().get("anthropic-beta")).toBe("claude-code-20250219,oauth-2025-04-20");
  });

  it("replaces any caller credential with the freshly resolved OAuth token", () => {
    const outgoing = build({
      authorization: "Bearer stale-token",
      "x-api-key": "sk-ant-should-not-travel",
      cookie: "session=should-not-travel",
      "proxy-authorization": "Basic should-not-travel",
    });

    expect(outgoing.get("authorization")).toBe("Bearer oauth-access-token");
    expect(outgoing.get("x-api-key")).toBeNull();
    expect(outgoing.get("cookie")).toBeNull();
    expect(outgoing.get("proxy-authorization")).toBeNull();
  });

  it("drops the content length of the untransformed body", () => {
    expect(build({ "content-length": "17" }).get("content-length")).toBeNull();
  });

  it("pins the Claude Code request identity", () => {
    const outgoing = build();

    expect(outgoing.get("user-agent")).toBe(CLAUDE_CODE_USER_AGENT);
    expect(outgoing.get("user-agent")).toBe("claude-cli/2.1.280 (external, sdk-cli)");
    expect(outgoing.get("x-app")).toBe("cli");
    expect(outgoing.get("accept")).toBe("application/json");
    expect(outgoing.get("anthropic-dangerous-direct-browser-access")).toBe("true");
    expect(outgoing.get("x-claude-code-session-id")).toBe(SESSION_ID);
  });

  it("preserves provider headers it does not own", () => {
    const outgoing = build({
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
      "x-trace-id": "trace-1",
    });

    expect(outgoing.get("anthropic-version")).toBe("2023-06-01");
    expect(outgoing.get("content-type")).toBe("application/json");
    expect(outgoing.get("x-trace-id")).toBe("trace-1");
  });

  it("preserves a supplied request id and mints a fresh one per attempt otherwise", () => {
    expect(build({ "x-client-request-id": "supplied-id" }).get("x-client-request-id")).toBe(
      "supplied-id",
    );

    const first = build().get("x-client-request-id");
    const second = build().get("x-client-request-id");

    expect(first).toMatch(/^[0-9a-f-]{36}$/u);
    expect(second).toMatch(/^[0-9a-f-]{36}$/u);
    expect(first).not.toBe(second);
  });

  it("never fabricates a client runtime profile", () => {
    const names = [...build().keys()];

    expect(names.filter((name) => name.startsWith("x-stainless"))).toEqual([]);
  });
});
