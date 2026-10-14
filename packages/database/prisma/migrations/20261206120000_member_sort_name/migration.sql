-- AlterTable
ALTER TABLE "member" ADD COLUMN     "sortName" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "member_organizationId_deactivated_sortName_id_idx" ON "member"("organizationId", "deactivated", "sortName", "id");

-- db-object member_sort_name sha256:3fed294518c6bb760fb4392d755f7213970374ee9d6c718ea0b3ec86755a2440
CREATE OR REPLACE FUNCTION "member_sort_name"(p_name text, p_first_name text, p_last_name text) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
SELECT lower(coalesce(
  nullif(btrim(regexp_replace(p_name, '\s+', ' ', 'g')), ''),
  nullif(btrim(regexp_replace(coalesce(p_first_name, '') || ' ' || coalesce(p_last_name, ''), '\s+', ' ', 'g')), ''),
  'Unknown member'
))
$fn$;

-- db-object member_sort_name_fill sha256:61f7291f1d0b5e07d445fac22c79a1c8d25babba20c0cc0190cbbd6e3fe5b22d
CREATE OR REPLACE FUNCTION "member_sort_name_fill"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  NEW."sortName" := coalesce(
    (SELECT member_sort_name(u."name", u."firstName", u."lastName") FROM "user" u WHERE u."id" = NEW."userId"),
    ''
  );

  RETURN NEW;
END;
$fn$;

-- db-object member_sort_name_follow_user sha256:9cd207019db1c9bf4f81572f03a4cc28753ebe06ec561cd2f4d3e450b2af496f
CREATE OR REPLACE FUNCTION "member_sort_name_follow_user"() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  v_sort_name text := member_sort_name(NEW."name", NEW."firstName", NEW."lastName");
BEGIN
  UPDATE "member" SET "sortName" = v_sort_name
  WHERE "userId" = NEW."id" AND "sortName" IS DISTINCT FROM v_sort_name;

  RETURN NULL;
END;
$fn$;

-- db-object member_sort_name_on_member sha256:f29ea076ecfe41599164a243ffc72f7cd3d86b9fe7d424520e0a326293b7f21e
DROP TRIGGER IF EXISTS "member_sort_name_on_member" ON "member";
CREATE TRIGGER "member_sort_name_on_member" BEFORE INSERT OR UPDATE OF "userId" ON "member" FOR EACH ROW EXECUTE FUNCTION "member_sort_name_fill"();

-- db-object member_sort_name_on_user sha256:da0c009d33a945ddeb84ab421cc2f7cbc7ffe5f6726e4ab903d0e338304d3155
DROP TRIGGER IF EXISTS "member_sort_name_on_user" ON "user";
CREATE TRIGGER "member_sort_name_on_user" AFTER UPDATE OF "name", "firstName", "lastName" ON "user" FOR EACH ROW WHEN (OLD."name" IS DISTINCT FROM NEW."name"
    OR OLD."firstName" IS DISTINCT FROM NEW."firstName"
    OR OLD."lastName" IS DISTINCT FROM NEW."lastName") EXECUTE FUNCTION "member_sort_name_follow_user"();
