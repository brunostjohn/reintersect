import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../../prisma/migrations/20261113120000_member_actor_profile/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

describe("member actor public profile", () => {
  it("backfills existing names, projects new actors and follows user name changes", async () => {
    const db = new PGlite();

    try {
      await db.exec(`
        CREATE TABLE "user" ("id" text PRIMARY KEY, "name" text NOT NULL, "firstName" text, "lastName" text);
        CREATE TABLE "member" ("id" text PRIMARY KEY, "userId" text NOT NULL);
        CREATE TABLE "Actor" ("id" text PRIMARY KEY, "kind" text NOT NULL, "memberId" text, "displayName" text);
        INSERT INTO "user" VALUES ('user', 'Before', NULL, NULL);
        INSERT INTO "member" VALUES ('existing', 'user'), ('new', 'user');
        INSERT INTO "Actor" VALUES ('existing', 'member', 'existing', NULL), ('external', 'external', NULL, 'External');
      `);
      await db.exec(migration);

      expect(
        (await db.query(`SELECT "displayName" FROM "Actor" WHERE "id" = 'existing'`)).rows,
      ).toEqual([{ displayName: "Before" }]);

      await db.exec(`INSERT INTO "Actor" VALUES ('new', 'member', 'new', NULL)`);

      expect((await db.query(`SELECT "displayName" FROM "Actor" WHERE "id" = 'new'`)).rows).toEqual(
        [{ displayName: "Before" }],
      );

      await db.exec(`UPDATE "user" SET "name" = 'After' WHERE "id" = 'user'`);

      expect(
        (await db.query(`SELECT "id", "displayName" FROM "Actor" ORDER BY "id"`)).rows,
      ).toEqual([
        { id: "existing", displayName: "After" },
        { id: "external", displayName: "External" },
        { id: "new", displayName: "After" },
      ]);
      await db.exec(
        `UPDATE "user" SET "name" = ' ', "firstName" = ' First ', "lastName" = 'Last' WHERE "id" = 'user'`,
      );

      expect((await db.query(`SELECT "displayName" FROM "Actor" WHERE "id" = 'new'`)).rows).toEqual(
        [{ displayName: "First Last" }],
      );
    } finally {
      await db.close();
    }
  });
});
