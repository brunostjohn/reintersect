import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  LocalModelCredentialsDecodeError,
  type LocalModelCredentialsOptions,
  readLocalModelCredentials,
} from "#localModelCredentials";

const base64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url").replace(/=+$/, "");

const jwt = (claims: object) => `header.${base64url(claims)}.signature`;

const CODEX_EXPIRY_SECONDS = 1_800_000_000;

const CODEX_ACCESS_TOKEN = jwt({ exp: CODEX_EXPIRY_SECONDS });

const CODEX_ID_TOKEN = jwt({
  email: "local@example.test",
  "https://api.openai.com/auth": { chatgpt_account_id: "acct-from-claims" },
});

const CLAUDE_CODE_KEYCHAIN_JSON = JSON.stringify({
  claudeAiOauth: {
    accessToken: "claude-access",
    refreshToken: "claude-refresh",
    expiresAt: 1_900_000_000_000,
    scopes: ["user:inference"],
    subscriptionType: "max",
    unknownExtraKey: "tolerated",
  },
});

const CODEX_AUTH_JSON = JSON.stringify({
  OPENAI_API_KEY: null,
  tokens: {
    id_token: CODEX_ID_TOKEN,
    access_token: CODEX_ACCESS_TOKEN,
    refresh_token: "codex-refresh",
    account_id: "acct-from-tokens",
  },
  last_refresh: "2026-09-15T00:00:00.000Z",
  unknownExtraKey: "tolerated",
});

interface StubFiles {
  readonly claudeCode?: string;
  readonly codex?: string;
}

const files =
  ({ claudeCode, codex }: StubFiles) =>
  (path: string) => {
    const contents = path.endsWith("auth.json") ? codex : claudeCode;

    return contents === undefined
      ? Promise.reject(new Error("no such file"))
      : Promise.resolve(contents);
  };

const stub = (overrides: Partial<LocalModelCredentialsOptions>): LocalModelCredentialsOptions => ({
  execFile: () => Promise.reject(new Error("keychain not stubbed")),
  readFile: files({}),
  platform: "darwin",
  hostname: "test-host",
  home: "/home/test",
  ...overrides,
});

const bothPresent = stub({
  execFile: () => Promise.resolve(`${CLAUDE_CODE_KEYCHAIN_JSON}\n`),
  readFile: files({ codex: CODEX_AUTH_JSON }),
});

describe("readLocalModelCredentials", () => {
  it("decodes the Claude Code keychain envelope into provider specifics", async () => {
    const { claudeCode, sources } = await readLocalModelCredentials(bothPresent);

    expect(sources.claudeCode).toBe("keychain");
    expect(Option.getOrThrow(claudeCode)).toMatchObject({
      accessToken: "claude-access",
      refreshToken: "claude-refresh",
      expiresAt: new Date(1_900_000_000_000),
      accountId: null,
      email: null,
    });
  });

  it("derives a stable 64 character device id per machine anchor", async () => {
    const first = await readLocalModelCredentials(bothPresent);
    const second = await readLocalModelCredentials(bothPresent);
    const elsewhere = await readLocalModelCredentials(
      stub({ ...bothPresent, hostname: "other-host" }),
    );

    const { deviceId } = Option.getOrThrow(first.claudeCode);

    expect(deviceId).toMatch(/^[0-9a-f]{64}$/);
    expect(Option.getOrThrow(second.claudeCode).deviceId).toBe(deviceId);
    expect(Option.getOrThrow(elsewhere.claudeCode).deviceId).not.toBe(deviceId);
  });

  it("reads the Codex file, its expiry from the access token, and its identity from the id token", async () => {
    const { codex, sources } = await readLocalModelCredentials(bothPresent);

    expect(sources.codex).toBe("file");
    expect(Option.getOrThrow(codex)).toStrictEqual({
      accessToken: CODEX_ACCESS_TOKEN,
      refreshToken: "codex-refresh",
      idToken: CODEX_ID_TOKEN,
      expiresAt: new Date(CODEX_EXPIRY_SECONDS * 1000),
      accountId: "acct-from-claims",
      email: "local@example.test",
      scope: null,
      tokenType: "Bearer",
    });
  });

  it("falls back to the tokens account id when the id token carries no auth claim", async () => {
    const withoutClaim = JSON.stringify({
      tokens: {
        id_token: jwt({ email: "local@example.test" }),
        access_token: CODEX_ACCESS_TOKEN,
        refresh_token: "codex-refresh",
        account_id: "acct-from-tokens",
      },
    });

    const { codex } = await readLocalModelCredentials(
      stub({ readFile: files({ codex: withoutClaim }) }),
    );

    expect(Option.getOrThrow(codex).accountId).toBe("acct-from-tokens");
  });

  it("reads the Claude Code file when the keychain is unavailable", async () => {
    const { claudeCode, sources } = await readLocalModelCredentials(
      stub({
        execFile: () => Promise.reject(new Error("security: command not found")),
        readFile: files({ claudeCode: CLAUDE_CODE_KEYCHAIN_JSON }),
      }),
    );

    expect(sources.claudeCode).toBe("file");
    expect(Option.isSome(claudeCode)).toBe(true);
  });

  it("skips the keychain entirely off darwin", async () => {
    const attempted: string[] = [];

    const { sources } = await readLocalModelCredentials(
      stub({
        platform: "linux",
        execFile: (file) => {
          attempted.push(file);

          return Promise.resolve(CLAUDE_CODE_KEYCHAIN_JSON);
        },
      }),
    );

    expect(attempted).toStrictEqual([]);
    expect(sources.claudeCode).toBe("absent");
  });

  it("reports absent sources as none rather than failing", async () => {
    const { claudeCode, codex, sources } = await readLocalModelCredentials(stub({}));

    expect(Option.isNone(claudeCode)).toBe(true);
    expect(Option.isNone(codex)).toBe(true);
    expect(sources).toStrictEqual({ claudeCode: "absent", codex: "absent" });
  });

  it("treats an empty keychain payload as absent", async () => {
    const { sources } = await readLocalModelCredentials(
      stub({ execFile: () => Promise.resolve("\n") }),
    );

    expect(sources.claudeCode).toBe("absent");
  });

  it("names the missing key path and never echoes a value when an envelope is undecodable", async () => {
    const missingRefresh = JSON.stringify({
      claudeAiOauth: { accessToken: "claude-access", expiresAt: 1_900_000_000_000 },
    });

    const failure = await readLocalModelCredentials(
      stub({ execFile: () => Promise.resolve(missingRefresh) }),
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(LocalModelCredentialsDecodeError);
    expect((failure as LocalModelCredentialsDecodeError).keyPaths).toStrictEqual([
      "claudeAiOauth.refreshToken",
    ]);
    expect((failure as LocalModelCredentialsDecodeError).message).toBe(
      "local claudeCode credentials could not be decoded at: claudeAiOauth.refreshToken",
    );
    expect((failure as LocalModelCredentialsDecodeError).message).not.toContain("claude-access");
  });

  it("names the missing Codex token key", async () => {
    const missingTokens = JSON.stringify({ OPENAI_API_KEY: "sk-local" });

    const failure = await readLocalModelCredentials(
      stub({ readFile: files({ codex: missingTokens }) }),
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(LocalModelCredentialsDecodeError);
    expect((failure as LocalModelCredentialsDecodeError).keyPaths).toStrictEqual(["tokens"]);
    expect((failure as LocalModelCredentialsDecodeError).message).not.toContain("sk-local");
  });
});
