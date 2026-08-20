import type { Prisma } from "@reintersect/database";
import type { SpecificsWithoutDBAKeys } from "#types/modelAuth";
import { afterAll, describe, expect, it } from "@effect/vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import { specificsCreate, specificsUpsert } from "#services/userModelCredentials/specificsWrite";

const EXPIRES_AT = new Date("2026-08-13T12:00:00.000Z");

const CODEX_SPECIFICS: SpecificsWithoutDBAKeys<"OpenAICodex"> = {
  accessToken: "codex-access",
  refreshToken: "codex-refresh",
  idToken: "codex-id",
  expiresAt: EXPIRES_AT,
  accountId: "codex-account",
  email: "someone@example.com",
  scope: "openid profile",
  tokenType: "Bearer",
};

const CLAUDE_CODE_SPECIFICS: SpecificsWithoutDBAKeys<"AnthropicClaudeCode"> = {
  accessToken: "claude-access",
  refreshToken: "claude-refresh",
  expiresAt: EXPIRES_AT,
  accountId: "claude-account",
  email: "someone@example.com",
  deviceId: "device-1",
};

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: "postgresql://nobody:nobody@127.0.0.1:1/none" }),
});

afterAll(() => db.$disconnect());

const rejectedByValidation = (data: Prisma.ThirdPartyModelAuthUpdateInput) =>
  db.thirdPartyModelAuth
    .update({ where: { userId_provider: { userId: "u", provider: "OpenAICodex" } }, data })
    .then(() => false)
    .catch((error: Error) => error.constructor.name === "PrismaClientValidationError");

describe("specificsUpsert", () => {
  it("wraps Codex tokens in a nested upsert so an existing row is rewritten", () => {
    expect(specificsUpsert("OpenAICodex", CODEX_SPECIFICS)).toStrictEqual({
      codexProviderSpecifics: {
        upsert: { create: CODEX_SPECIFICS, update: CODEX_SPECIFICS },
      },
    });
  });

  it("wraps Claude Code tokens under its own relation key", () => {
    expect(specificsUpsert("AnthropicClaudeCode", CLAUDE_CODE_SPECIFICS)).toStrictEqual({
      anthropicClaudeCodeProviderSpecifics: {
        upsert: { create: CLAUDE_CODE_SPECIFICS, update: CLAUDE_CODE_SPECIFICS },
      },
    });
  });
});

describe("specificsCreate", () => {
  it("uses a nested create, the only nested write a create branch accepts", () => {
    expect(specificsCreate("OpenAICodex", CODEX_SPECIFICS)).toStrictEqual({
      codexProviderSpecifics: { create: CODEX_SPECIFICS },
    });
  });

  it("carries the required deviceId through for Claude Code", () => {
    expect(specificsCreate("AnthropicClaudeCode", CLAUDE_CODE_SPECIFICS)).toStrictEqual({
      anthropicClaudeCodeProviderSpecifics: { create: CLAUDE_CODE_SPECIFICS },
    });
  });
});

describe("what Prisma accepts", () => {
  it("takes the Codex upsert payload", async () => {
    expect(await rejectedByValidation(specificsUpsert("OpenAICodex", CODEX_SPECIFICS))).toBe(false);
  });

  it("takes the Claude Code upsert payload", async () => {
    expect(
      await rejectedByValidation(specificsUpsert("AnthropicClaudeCode", CLAUDE_CODE_SPECIFICS)),
    ).toBe(false);
  });

  it("refuses tokens assigned straight to the relation field", async () => {
    expect(await rejectedByValidation({ codexProviderSpecifics: CODEX_SPECIFICS } as never)).toBe(
      true,
    );
  });

  it("refuses a nested update carrying keys that are not columns", async () => {
    expect(
      await rejectedByValidation({
        anthropicClaudeCodeProviderSpecifics: {
          update: { accessToken: "a", refreshToken: "b", expiresIn: 3600 },
        },
      } as never),
    ).toBe(true);
  });
});
