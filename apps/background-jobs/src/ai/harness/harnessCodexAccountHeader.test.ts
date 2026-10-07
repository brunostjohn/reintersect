import { createCredentialRequestTransformation } from "@ai-sdk/harness/utils";
import { describe, expect, it } from "@effect/vitest";
import { chatgptAccountRules } from "./harnessCodexAccountHeader";

const CODEX_URL = "https://chatgpt.com/backend-api/codex";
const PLACEHOLDER = "aisdkhc_codex_placeholder";

const codexRule = (headers: Readonly<Record<string, string>>) =>
  createCredentialRequestTransformation({
    matchUrl: CODEX_URL,
    matchHeaders: { Authorization: `Bearer ${PLACEHOLDER}` },
    transformHeaders: headers,
  });

const githubRule = createCredentialRequestTransformation({
  matchUrl: "https://api.github.com",
  matchHeaders: { authorization: "token github-placeholder" },
  transformHeaders: { authorization: "token github-token" },
});

describe("chatgptAccountRules", () => {
  it("adds the account header to the rule that carries the switched token", () => {
    const rules = chatgptAccountRules({ token: "token-b", accountId: "chatgpt-b" });
    const base = codexRule({ Authorization: "Bearer token-b" });

    expect(rules.install([base, githubRule])).toStrictEqual([
      {
        match: base.match,
        transform: {
          headers: { Authorization: "Bearer token-b", "ChatGPT-Account-ID": "chatgpt-b" },
        },
      },
    ]);
    expect(rules.replaced(base)).toBe(true);
    expect(rules.replaced(githubRule)).toBe(false);
  });

  it("rewrites an account header a previous switch installed", () => {
    const rules = chatgptAccountRules({ token: "token-c", accountId: "chatgpt-c" });
    const switched = codexRule({
      Authorization: "Bearer token-c",
      "chatgpt-account-id": "chatgpt-b",
    });

    expect(rules.install([switched])).toStrictEqual([
      {
        match: switched.match,
        transform: {
          headers: { Authorization: "Bearer token-c", "ChatGPT-Account-ID": "chatgpt-c" },
        },
      },
    ]);
    expect(rules.replaced(switched)).toBe(false);
  });
});
