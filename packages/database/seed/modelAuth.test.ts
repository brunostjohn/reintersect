import type { PrismaClient } from "@reintersect/database/generatedClient";
import type { LocalModelCredentials } from "@reintersect/database/localModelCredentials";
import { Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import {
  localModelAuthGateClosed,
  resolveLocalModelAuthRows,
  seedLocalModelAuth,
} from "./modelAuth";

const EXPIRES_AT = new Date("2026-09-15T12:00:00.000Z");

const CLAUDE_CODE = {
  accessToken: "claude-access",
  refreshToken: "claude-refresh",
  expiresAt: EXPIRES_AT,
  accountId: null,
  email: null,
  deviceId: "b".repeat(64),
} as const;

const CODEX = {
  accessToken: "codex-access",
  refreshToken: "codex-refresh",
  idToken: "codex-id",
  expiresAt: EXPIRES_AT,
  accountId: "acct-local",
  email: "local@example.test",
  scope: null,
  tokenType: "Bearer",
} as const;

const BOTH: LocalModelCredentials = {
  claudeCode: Option.some(CLAUDE_CODE),
  codex: Option.some(CODEX),
  sources: { claudeCode: "keychain", codex: "file" },
};

const NEITHER: LocalModelCredentials = {
  claudeCode: Option.none(),
  codex: Option.none(),
  sources: { claudeCode: "absent", codex: "absent" },
};

interface RecordedUpsert {
  readonly where: { id: string };
  readonly create: { id: string } & Record<string, unknown>;
  readonly update: Record<string, unknown>;
}

const recordingDatabase = (userIds: readonly string[]) => {
  const upserts: RecordedUpsert[] = [];

  const db = {
    user: { findMany: () => Promise.resolve(userIds.map((id) => ({ id }))) },
    thirdPartyModelAuth: {
      upsert: (args: RecordedUpsert) => {
        upserts.push(args);

        return Promise.resolve({});
      },
    },
  } as unknown as PrismaClient;

  return { db, upserts };
};

describe("localModelAuthGateClosed", () => {
  it("stays open on a plain developer machine", () => {
    expect(localModelAuthGateClosed({})).toBe(false);
    expect(localModelAuthGateClosed({ SEED_LOCAL_MODEL_AUTH: "1" })).toBe(false);
  });

  it("closes for the opt out, for CI, and for Playwright seeds", () => {
    expect(localModelAuthGateClosed({ SEED_LOCAL_MODEL_AUTH: "0" })).toBe(true);
    expect(localModelAuthGateClosed({ CI: "true" })).toBe(true);
    expect(localModelAuthGateClosed({ IN_PLAYWRIGHT: "1" })).toBe(true);
  });
});

describe("resolveLocalModelAuthRows", () => {
  it("carries the Codex identity and leaves Claude Code without an account email", () => {
    expect(resolveLocalModelAuthRows(BOTH)).toStrictEqual([
      {
        provider: "AnthropicClaudeCode",
        accountEmail: null,
        tokenExpiresAt: EXPIRES_AT,
        specifics: CLAUDE_CODE,
      },
      {
        provider: "OpenAICodex",
        accountEmail: "local@example.test",
        tokenExpiresAt: EXPIRES_AT,
        specifics: CODEX,
      },
    ]);
  });

  it("resolves nothing when both sources are absent", () => {
    expect(resolveLocalModelAuthRows(NEITHER)).toStrictEqual([]);
  });
});

describe("seedLocalModelAuth", () => {
  it("never reads the sources when the gate is closed", async () => {
    const { db, upserts } = recordingDatabase(["user-a"]);
    const read = vi.fn(() => Promise.resolve(BOTH));

    for (const env of [{ SEED_LOCAL_MODEL_AUTH: "0" }, { CI: "true" }, { IN_PLAYWRIGHT: "1" }]) {
      await seedLocalModelAuth(db, { env, read });
    }

    expect(read).not.toHaveBeenCalled();
    expect(upserts).toStrictEqual([]);
  });

  it("writes nothing when the machine has no local credentials", async () => {
    const { db, upserts } = recordingDatabase(["user-a"]);

    await seedLocalModelAuth(db, { env: {}, read: () => Promise.resolve(NEITHER) });

    expect(upserts).toStrictEqual([]);
  });

  it("attaches both providers to every seeded user with deterministic ids", async () => {
    const { db, upserts } = recordingDatabase(["user-a", "user-b"]);

    await seedLocalModelAuth(db, { env: {}, read: () => Promise.resolve(BOTH) });

    expect(upserts.map(({ create }) => create.id)).toStrictEqual([
      "local-model-auth-AnthropicClaudeCode-user-a",
      "local-model-auth-OpenAICodex-user-a",
      "local-model-auth-AnthropicClaudeCode-user-b",
      "local-model-auth-OpenAICodex-user-b",
    ]);
  });

  it("upserts the provider specifics so a header-only fixture row gains them", async () => {
    const { db, upserts } = recordingDatabase(["user-a"]);

    await seedLocalModelAuth(db, { env: {}, read: () => Promise.resolve(BOTH) });

    expect(upserts).toStrictEqual([
      {
        where: { id: "local-model-auth-AnthropicClaudeCode-user-a" },
        create: {
          id: "local-model-auth-AnthropicClaudeCode-user-a",
          userId: "user-a",
          provider: "AnthropicClaudeCode",
          providerAccountId: "local-AnthropicClaudeCode",
          accountEmail: null,
          tokenExpiresAt: EXPIRES_AT,
          refreshFailedAt: null,
          anthropicClaudeCodeProviderSpecifics: { create: CLAUDE_CODE },
        },
        update: {
          accountEmail: null,
          tokenExpiresAt: EXPIRES_AT,
          refreshFailedAt: null,
          anthropicClaudeCodeProviderSpecifics: {
            upsert: { create: CLAUDE_CODE, update: CLAUDE_CODE },
          },
        },
      },
      {
        where: { id: "local-model-auth-OpenAICodex-user-a" },
        create: {
          id: "local-model-auth-OpenAICodex-user-a",
          userId: "user-a",
          provider: "OpenAICodex",
          providerAccountId: "acct-local",
          accountEmail: "local@example.test",
          tokenExpiresAt: EXPIRES_AT,
          refreshFailedAt: null,
          codexProviderSpecifics: { create: CODEX },
        },
        update: {
          accountEmail: "local@example.test",
          tokenExpiresAt: EXPIRES_AT,
          refreshFailedAt: null,
          codexProviderSpecifics: { upsert: { create: CODEX, update: CODEX } },
        },
      },
    ]);
  });

  it("issues the same writes on a re-run", async () => {
    const first = recordingDatabase(["user-a"]);
    const second = recordingDatabase(["user-a"]);

    await seedLocalModelAuth(first.db, { env: {}, read: () => Promise.resolve(BOTH) });
    await seedLocalModelAuth(second.db, { env: {}, read: () => Promise.resolve(BOTH) });

    expect(second.upserts).toStrictEqual(first.upserts);
  });
});
