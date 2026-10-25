import { execFileSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CIRCLE_AGENT_TURN_SHAPE } from "./circleAgentTurnShape.ts";
import { VECTOR_EXTENSION_SQL } from "./extensions.ts";
import { renderGroup } from "./render.ts";

const SEED = `
INSERT INTO "organization" ("id", "name", "updatedAt") VALUES ('org1', 'Org', now());
INSERT INTO "user" ("id", "name", "email", "emailVerified", "updatedAt")
  VALUES ('user1', 'User', 'user1@example.com', true, now());
INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt")
  VALUES ('mem1', 'org1', 'user1', 'owner', now());
INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId") VALUES ('team1', 'Team', 'T', 'team', 'org1');
`;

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

const insertTurn = (pglite: PGlite, turn: string) =>
  pglite.exec(
    `INSERT INTO "CircleAgentTurn" ("id", "sourceKey", "teamId", "triggeredByMemberId", "trigger", "organizationId", "agentReplyId", "runConversationId", "chatConversationId", "decisionRunId", "resultDecisionId", "updatedAt") VALUES (${turn}, 'org1', 'reply', 'run', 'chat', 'decision', 'result', now())`,
  );

describe("circle agent turn shape objects", () => {
  const pglite = new PGlite({ extensions: { vector } });

  beforeAll(async () => {
    await pglite.exec(`${VECTOR_EXTENSION_SQL}\n${schemaSql()}`);
    await pglite.exec(renderGroup(CIRCLE_AGENT_TURN_SHAPE));
    await pglite.exec(SEED);
  }, 120_000);

  afterAll(() => pglite.close());

  it("applies the group idempotently", async () => {
    await pglite.exec(renderGroup(CIRCLE_AGENT_TURN_SHAPE));
    await pglite.exec(renderGroup(CIRCLE_AGENT_TURN_SHAPE));

    const checks = await pglite.query<{ count: number }>(
      `SELECT count(*)::int AS "count" FROM pg_constraint WHERE conname IN ('CircleAgentTurn_requester_check', 'CircleAgentTurn_anchor_check')`,
    );

    expect(checks.rows[0]?.count).toBe(2);
  });

  it("names a requesting member exactly for prompted turns", async () => {
    await insertTurn(pglite, `'asked1', 'asked1', 'team1', 'mem1', 'explicit'`);
    await insertTurn(pglite, `'report1', 'report1', 'team1', 'mem1', 'runReport'`);
    await insertTurn(pglite, `'unprompted1', 'unprompted1', 'team1', NULL, 'proactive'`);

    await expect(
      insertTurn(pglite, `'asked2', 'asked2', 'team1', NULL, 'checkBack'`),
    ).rejects.toThrow(/CircleAgentTurn_requester_check/);
    await expect(
      insertTurn(pglite, `'report2', 'report2', 'team1', NULL, 'runReport'`),
    ).rejects.toThrow(/CircleAgentTurn_requester_check/);
    await expect(
      insertTurn(pglite, `'unprompted2', 'unprompted2', 'team1', 'mem1', 'routine'`),
    ).rejects.toThrow(/CircleAgentTurn_requester_check/);
  });

  it("anchors every turn to a conversation or a circle", async () => {
    await expect(insertTurn(pglite, `'loose1', 'loose1', NULL, NULL, 'watch'`)).rejects.toThrow(
      /CircleAgentTurn_anchor_check/,
    );
  });
});
