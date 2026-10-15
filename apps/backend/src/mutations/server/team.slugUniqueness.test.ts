import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { NodeFileSystem } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { Effect } from "effect";
import { Client } from "pg";

it.scopedLive(
  "migrates circle slug uniqueness without altering rows and enforces workspace scope",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      const migrationRoot = new URL(
        "../../../../../packages/database/prisma/migrations/",
        import.meta.url,
      );
      const createIndex = yield* fs.readFileString(
        fileURLToPath(new URL("20261212120000_circle_slug_unique/migration.sql", migrationRoot)),
      );
      const dropIndex = yield* fs.readFileString(
        fileURLToPath(
          new URL("20261212120100_circle_slug_drop_old_index/migration.sql", migrationRoot),
        ),
      );
      const container = yield* Effect.acquireRelease(
        Effect.promise(() => new PostgreSqlContainer("postgres:17-alpine").start()),
        (started) => Effect.promise(() => started.stop()),
      );
      const client = yield* Effect.acquireRelease(
        Effect.promise(async () => {
          const connection = new Client({ connectionString: container.getConnectionUri() });
          await connection.connect();
          return connection;
        }),
        (connection) => Effect.promise(() => connection.end()),
      );
      const schema = `circle_slug_${createId()}`;

      yield* Effect.promise(async () => {
        await client.query(`CREATE SCHEMA "${schema}"`);
        await client.query(`SET search_path TO "${schema}"`);
        await client.query(
          'CREATE TABLE "Team" ("id" text PRIMARY KEY, "slug" text NOT NULL, "orgId" text NOT NULL)',
        );
        await client.query('CREATE INDEX "Team_slug_orgId_idx" ON "Team" ("slug", "orgId")');
        await client.query(
          `INSERT INTO "Team" VALUES ('one', 'design', 'workspace'), ('duplicate', 'design', 'workspace')`,
        );

        await expect(client.query(createIndex)).rejects.toMatchObject({ code: "23505" });
        expect((await client.query('SELECT COUNT(*)::int AS count FROM "Team"')).rows).toEqual([
          { count: 2 },
        ]);
        await client.query('DROP INDEX "Team_slug_orgId_key"');
        await client.query(`DELETE FROM "Team" WHERE "id" = 'duplicate'`);
        await client.query(createIndex);
        await client.query(dropIndex);

        await expect(
          client.query(`INSERT INTO "Team" VALUES ('two', 'design', 'workspace')`),
        ).rejects.toMatchObject({ code: "23505" });
        await client.query(
          `INSERT INTO "Team" VALUES ('other', 'design', 'another-workspace'), ('three', 'different', 'workspace')`,
        );
        await expect(
          client.query(`UPDATE "Team" SET "slug" = 'design' WHERE "id" = 'three'`),
        ).rejects.toMatchObject({ code: "23505" });
        expect(
          (await client.query('SELECT "id", "slug", "orgId" FROM "Team" ORDER BY "id"')).rows,
        ).toEqual([
          { id: "one", slug: "design", orgId: "workspace" },
          { id: "other", slug: "design", orgId: "another-workspace" },
          { id: "three", slug: "different", orgId: "workspace" },
        ]);
        const indexes = await client.query(
          "SELECT indexname FROM pg_indexes WHERE schemaname = $1 ORDER BY indexname",
          [schema],
        );
        expect(indexes.rows).toEqual([
          { indexname: "Team_pkey" },
          { indexname: "Team_slug_orgId_key" },
        ]);
      }).pipe(
        Effect.ensuring(Effect.promise(() => client.query(`DROP SCHEMA "${schema}" CASCADE`))),
      );
    }).pipe(Effect.provide(NodeFileSystem.layer)),
  120_000,
);
