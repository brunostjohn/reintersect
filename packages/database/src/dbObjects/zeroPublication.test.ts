import type { TableSchema } from "@rocicorp/zero";
import { execFileSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { schema } from "#zero/schema";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { renderGroup } from "./render.ts";
import {
  ZERO_PUBLICATION,
  ZERO_PUBLICATION_NAME,
  ZERO_PUBLICATION_TABLES,
} from "./zeroPublication.ts";

const SERVER_ONLY_TABLES = [
  "OpenAICodexAuth",
  "AnthropicClaudeCodeAuth",
  "AppStreamSecret",
  "AppSecret",
  "AgentEnvironmentVariableSecret",
  "TeamConnectionSecret",
  "ConnectChatInstallationSecret",
  "MemberAgentConversationCodingSandboxSecret",
  "McpConnectorSecret",
  "McpConnectionSecret",
  "PublicLinkSnapshot",
  "StoryDoc",
  "StoryDocUpdate",
  "StoryTaskLog",
  "account",
  "verification",
  "jwks",
  "twoFactor",
  "passkey",
  "ssoProvider",
  "OAuthApplication",
  "OAuthAccessToken",
  "OAuthConsent",
];

const schemaSql = () =>
  execFileSync(
    "prisma",
    ["migrate", "diff", "--from-empty", "--to-schema", "./prisma", "--script"],
    {
      cwd: fileURLToPath(new URL("../..", import.meta.url)),
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
      env: {
        ...process.env,
        DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://placeholder:5432/placeholder",
      },
    },
  );

describe("zero publication table list", () => {
  it("publishes the server table of every table in the Zero client schema", () => {
    const clientTables = Object.values<TableSchema>(schema.tables).map(
      (table) => table.serverName ?? table.name,
    );

    expect(new Set(ZERO_PUBLICATION_TABLES)).toEqual(new Set(clientTables));
    expect(ZERO_PUBLICATION_TABLES).toHaveLength(clientTables.length);
  });

  it("uses Postgres table names, honoring @@map", () => {
    expect(ZERO_PUBLICATION_TABLES).toEqual(
      expect.arrayContaining([
        "TeamMessageBoardPost",
        "user",
        "member",
        "fileUploads",
        "invite_code",
      ]),
    );
    expect(ZERO_PUBLICATION_TABLES).not.toContain("teamMessageBoardPost");
    expect(ZERO_PUBLICATION_TABLES).not.toContain("fileUpload");
  });

  it.each(SERVER_ONLY_TABLES)("keeps the server-only table %s out", (table) => {
    expect(ZERO_PUBLICATION_TABLES).not.toContain(table);
  });
});

describe("zero publication in Postgres", () => {
  const pglite = new PGlite({ extensions: { vector } });

  const publishedTables = async () => {
    const { rows } = await pglite.query<{ table: string }>(
      `SELECT tablename::text AS "table" FROM pg_publication_tables WHERE pubname = '${ZERO_PUBLICATION_NAME}' ORDER BY tablename COLLATE "C"`,
    );

    return rows.map(({ table }) => table);
  };

  beforeAll(async () => {
    await pglite.exec(`${VECTOR_EXTENSION_SQL}\n${schemaSql()}`);
  }, 120_000);

  afterAll(() => pglite.close());

  it("creates the publication once and applies idempotently", async () => {
    await pglite.exec(renderGroup(ZERO_PUBLICATION));
    await pglite.exec(renderGroup(ZERO_PUBLICATION));

    const publications = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS "count" FROM pg_publication WHERE pubname = '${ZERO_PUBLICATION_NAME}'`,
    );

    expect(publications.rows[0]?.count).toBe(1);
    expect(await publishedTables()).toEqual(ZERO_PUBLICATION_TABLES);
  });

  it("sets a drifted publication back to the exact table list", async () => {
    await pglite.exec(
      `ALTER PUBLICATION "${ZERO_PUBLICATION_NAME}" DROP TABLE "TeamMessageBoardPost"`,
    );
    await pglite.exec(
      `ALTER PUBLICATION "${ZERO_PUBLICATION_NAME}" ADD TABLE "StoryDoc", "StoryTaskLog"`,
    );
    await pglite.exec(renderGroup(ZERO_PUBLICATION));

    expect(await publishedTables()).toEqual(ZERO_PUBLICATION_TABLES);
  });
});
