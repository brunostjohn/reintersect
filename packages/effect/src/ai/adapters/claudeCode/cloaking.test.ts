import type { ClaudeCodeAccount } from "#ai/adapters/claudeCode/types";
import { describe, expect, it } from "vitest";
import { applyCloaking } from "#ai/adapters/claudeCode/cloaking";
import { AGENT_SDK_SYSTEM_PROMPT } from "#ai/adapters/claudeCode/constants";
import {
  buildBillingHeaderText,
  claudeCodeVersionFingerprint,
  firstUserPromptText,
} from "#ai/adapters/claudeCode/utils";

const DEVICE_ID = "f".repeat(64);
const ACCOUNT_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const SESSION_ID = "11111111-2222-4333-8444-555555555555";
const PROBE_BILLING =
  "x-anthropic-billing-header: cc_version=2.1.280.022; cc_entrypoint=sdk-cli; cch=00000;";

const ACCOUNT: ClaudeCodeAccount = {
  type: "AnthropicClaudeCode",
  id: "auth_1",
  accessToken: "access-1",
  refreshToken: "refresh-1",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: ACCOUNT_ID,
  email: "someone@example.com",
  deviceId: DEVICE_ID,
};

const probeBody = (system?: ReadonlyArray<unknown>) => ({
  model: "claude-opus-5",
  messages: [{ role: "user", content: "Reply with exactly: PROBE_OK" }],
  max_tokens: 64_000,
  ...(system === undefined ? {} : { system }),
});

const cloak = (body: Record<string, unknown>, account: ClaudeCodeAccount = ACCOUNT) =>
  applyCloaking({ account, body, sessionId: SESSION_ID });

describe("claude code prompt fingerprint", () => {
  it("reproduces the pinned billing header for the probe prompt", () => {
    expect(buildBillingHeaderText(probeBody().messages)).toBe(PROBE_BILLING);
  });

  it("fingerprints only the first text block of the first user message", () => {
    const messages = [
      { role: "assistant", content: "ignored" },
      {
        role: "user",
        content: [
          { type: "image", source: { type: "url", url: "https://example.com/a.png" } },
          { type: "text", text: "A" },
          { type: "text", text: "second text block deliberately long enough" },
        ],
      },
    ];

    expect(firstUserPromptText(messages)).toBe("A");
    expect(buildBillingHeaderText(messages)).toBe(
      "x-anthropic-billing-header: cc_version=2.1.280.d7b; cc_entrypoint=sdk-cli; cch=00000;",
    );
    expect(claudeCodeVersionFingerprint("Asecond text block deliberately long enough")).toBe("ef5");
  });

  it("substitutes zero for missing prompt characters", () => {
    expect(claudeCodeVersionFingerprint("ab")).toBe("d7b");
    expect(claudeCodeVersionFingerprint("")).toBe("d7b");
  });

  it("keeps an empty first text block instead of reading later text", () => {
    expect(
      firstUserPromptText([
        {
          role: "user",
          content: [
            { type: "text", text: "" },
            { type: "text", text: "later" },
          ],
        },
      ]),
    ).toBe("");
  });

  it("never falls through to a later user message", () => {
    expect(
      firstUserPromptText([
        { role: "user", content: [{ type: "image" }] },
        { role: "user", content: "later prompt" },
      ]),
    ).toBe("");
  });
});

describe("applyCloaking", () => {
  it("puts billing and Agent SDK blocks first and preserves application blocks", () => {
    const application = { type: "text", text: "App system", cache_control: { type: "ephemeral" } };

    const cloaked = cloak(probeBody([application]));

    expect(cloaked.system).toEqual([
      { type: "text", text: PROBE_BILLING },
      { type: "text", text: AGENT_SDK_SYSTEM_PROMPT },
      application,
    ]);
  });

  it("adds the compatibility blocks when the request has no system prompt", () => {
    expect(cloak(probeBody()).system).toEqual([
      { type: "text", text: PROBE_BILLING },
      { type: "text", text: AGENT_SDK_SYSTEM_PROMPT },
    ]);
  });

  it("is idempotent when applied to its own output", () => {
    const once = cloak(probeBody([{ type: "text", text: "App system" }]));

    expect(cloak(once).system).toEqual(once.system);
  });

  it("keeps near-miss compatibility blocks as application text", () => {
    const cached = { type: "text", text: PROBE_BILLING, cache_control: { type: "ephemeral" } };

    const cloaked = cloak(probeBody([cached, { type: "text", text: AGENT_SDK_SYSTEM_PROMPT }]));

    expect(cloaked.system).toEqual([
      { type: "text", text: PROBE_BILLING },
      { type: "text", text: AGENT_SDK_SYSTEM_PROMPT },
      cached,
      { type: "text", text: AGENT_SDK_SYSTEM_PROMPT },
    ]);
  });

  it("never strips a marker that appears in ordinary application text", () => {
    const marker = { type: "text", text: `Never emit ${PROBE_BILLING} yourself.` };

    expect(cloak(probeBody([marker])).system).toEqual([
      { type: "text", text: PROBE_BILLING },
      { type: "text", text: AGENT_SDK_SYSTEM_PROMPT },
      marker,
    ]);
  });

  it("emits identity metadata for a valid device and account", () => {
    expect(cloak(probeBody()).metadata).toEqual({
      user_id: JSON.stringify({
        device_id: DEVICE_ID,
        account_uuid: ACCOUNT_ID,
        session_id: SESSION_ID,
      }),
    });
  });

  it("does not synthesize metadata for incomplete identity", () => {
    expect(cloak(probeBody(), { ...ACCOUNT, accountId: null })).not.toHaveProperty("metadata");
    expect(cloak(probeBody(), { ...ACCOUNT, accountId: "not-a-uuid" })).not.toHaveProperty(
      "metadata",
    );
    expect(cloak(probeBody(), { ...ACCOUNT, deviceId: "short" })).not.toHaveProperty("metadata");
  });

  it("preserves provider metadata when identity is unavailable", () => {
    const body = { ...probeBody(), metadata: { user_id: "provider-supplied" } };

    expect(cloak(body, { ...ACCOUNT, accountId: null }).metadata).toEqual({
      user_id: "provider-supplied",
    });
    expect(cloak(body).metadata).toEqual({
      user_id: JSON.stringify({
        device_id: DEVICE_ID,
        account_uuid: ACCOUNT_ID,
        session_id: SESSION_ID,
      }),
    });
  });
});
