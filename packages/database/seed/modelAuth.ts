import type { PrismaClient } from "@reintersect/database/generatedClient";
import type {
  ClaudeCodeLocalCredentials,
  CodexLocalCredentials,
  LocalModelCredentials,
  LocalModelCredentialsSources,
} from "@reintersect/database/localModelCredentials";
import {
  CLAUDE_CODE_CREDENTIALS_FILE,
  CODEX_AUTH_FILE,
  readLocalModelCredentials,
} from "@reintersect/database/localModelCredentials";
import { Array, Option } from "effect";

export type LocalModelAuthRow =
  | {
      readonly provider: "AnthropicClaudeCode";
      readonly accountEmail: null;
      readonly tokenExpiresAt: Date | null;
      readonly specifics: ClaudeCodeLocalCredentials;
    }
  | {
      readonly provider: "OpenAICodex";
      readonly accountEmail: string | null;
      readonly tokenExpiresAt: Date | null;
      readonly specifics: CodexLocalCredentials;
    };

export interface SeedLocalModelAuthOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly read?: () => Promise<LocalModelCredentials>;
}

export const localModelAuthGateClosed = (env: NodeJS.ProcessEnv) =>
  env.SEED_LOCAL_MODEL_AUTH === "0" || Boolean(env.CI) || Boolean(env.IN_PLAYWRIGHT);

export const resolveLocalModelAuthRows = (
  credentials: LocalModelCredentials,
): readonly LocalModelAuthRow[] => [
  ...Array.map(
    Array.fromOption(credentials.claudeCode),
    (specifics): LocalModelAuthRow => ({
      provider: "AnthropicClaudeCode",
      accountEmail: null,
      tokenExpiresAt: specifics.expiresAt,
      specifics,
    }),
  ),
  ...Array.map(
    Array.fromOption(credentials.codex),
    (specifics): LocalModelAuthRow => ({
      provider: "OpenAICodex",
      accountEmail: specifics.email,
      tokenExpiresAt: specifics.expiresAt,
      specifics,
    }),
  ),
];

const summariseSources = ({ claudeCode, codex }: LocalModelCredentialsSources) => {
  const claudeCodeFrom = claudeCode === "keychain" ? "keychain" : CLAUDE_CODE_CREDENTIALS_FILE;

  return Array.filterMap(
    [
      { label: "claude code", present: claudeCode !== "absent", from: claudeCodeFrom },
      { label: "codex", present: codex !== "absent", from: CODEX_AUTH_FILE },
    ],
    ({ label, present, from }) => (present ? Option.some(`${label} from ${from}`) : Option.none()),
  );
};

const specificsCreate = (row: LocalModelAuthRow) =>
  row.provider === "AnthropicClaudeCode"
    ? { anthropicClaudeCodeProviderSpecifics: { create: row.specifics } }
    : { codexProviderSpecifics: { create: row.specifics } };

const specificsUpsert = (row: LocalModelAuthRow) =>
  row.provider === "AnthropicClaudeCode"
    ? {
        anthropicClaudeCodeProviderSpecifics: {
          upsert: { create: row.specifics, update: row.specifics },
        },
      }
    : { codexProviderSpecifics: { upsert: { create: row.specifics, update: row.specifics } } };

export const seedLocalModelAuth = async (db: PrismaClient, options?: SeedLocalModelAuthOptions) => {
  const env = options?.env ?? process.env;

  if (localModelAuthGateClosed(env)) return;

  const credentials = await (options?.read ?? readLocalModelCredentials)();
  const rows = resolveLocalModelAuthRows(credentials);

  if (rows.length === 0) {
    console.log("local model credentials: none found, skipped");

    return;
  }

  const users = await db.user.findMany({ select: { id: true } });

  for (const { id: userId } of users) {
    for (const row of rows) {
      const id = `local-model-auth-${row.provider}-${userId}`;

      await db.thirdPartyModelAuth.upsert({
        where: { id },
        create: {
          id,
          userId,
          provider: row.provider,
          providerAccountId: row.specifics.accountId ?? `local-${row.provider}`,
          accountEmail: row.accountEmail,
          tokenExpiresAt: row.tokenExpiresAt,
          refreshFailedAt: null,
          ...specificsCreate(row),
        },
        update: {
          accountEmail: row.accountEmail,
          tokenExpiresAt: row.tokenExpiresAt,
          refreshFailedAt: null,
          ...specificsUpsert(row),
        },
      });
    }
  }

  console.log(
    `local model credentials: ${summariseSources(credentials.sources).join(", ")}, ${users.length} ${users.length === 1 ? "user" : "users"}`,
  );
};
