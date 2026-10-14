

-- db-object member_actor_profile_insert sha256:f2800f5103790179d9f25f205822e5e382aa51796fc1623e7db7394efd496c9f
CREATE OR REPLACE FUNCTION "member_actor_profile_insert"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."kind" = 'member' THEN
    SELECT COALESCE(NULLIF(btrim(u."name"), ''), NULLIF(concat_ws(' ', NULLIF(btrim(u."firstName"), ''), NULLIF(btrim(u."lastName"), '')), ''), 'Unknown member') INTO NEW."displayName"
    FROM "member" m JOIN "user" u ON u."id" = m."userId"
    WHERE m."id" = NEW."memberId";
  END IF;
  RETURN NEW;
END;
$fn$;

-- db-object member_actor_profile_update sha256:4d29e90a852848d64fe8d4edee5667cb02e3411ab67ef9a7e3d7c2db4ec51307
CREATE OR REPLACE FUNCTION "member_actor_profile_update"() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  UPDATE "Actor" a SET "displayName" = COALESCE(NULLIF(btrim(NEW."name"), ''), NULLIF(concat_ws(' ', NULLIF(btrim(NEW."firstName"), ''), NULLIF(btrim(NEW."lastName"), '')), ''), 'Unknown member')
  FROM "member" m
  WHERE a."memberId" = m."id" AND m."userId" = NEW."id" AND a."kind" = 'member';
  RETURN NULL;
END;
$fn$;

-- db-object member_actor_profile_insert_trigger sha256:2fd062e991398b252877eb7782c9c11232c937af4394cc3ef93855b3cef3e216
DROP TRIGGER IF EXISTS "member_actor_profile_insert_trigger" ON "Actor";
CREATE TRIGGER "member_actor_profile_insert_trigger" BEFORE INSERT ON "Actor" FOR EACH ROW EXECUTE FUNCTION "member_actor_profile_insert"();

-- db-object member_actor_profile_update_trigger sha256:b51ee50ea1cbb79557670ee7c925ac910d1ec0e60edf9a88d874b741fbd9e195
DROP TRIGGER IF EXISTS "member_actor_profile_update_trigger" ON "user";
CREATE TRIGGER "member_actor_profile_update_trigger" AFTER UPDATE OF "name", "firstName", "lastName" ON "user" FOR EACH ROW WHEN ((OLD."name", OLD."firstName", OLD."lastName") IS DISTINCT FROM (NEW."name", NEW."firstName", NEW."lastName")) EXECUTE FUNCTION "member_actor_profile_update"();

UPDATE "Actor" a SET "displayName" = COALESCE(NULLIF(btrim(u."name"), ''), NULLIF(concat_ws(' ', NULLIF(btrim(u."firstName"), ''), NULLIF(btrim(u."lastName"), '')), ''), 'Unknown member')
FROM "member" m JOIN "user" u ON u."id" = m."userId"
WHERE a."memberId" = m."id" AND a."kind" = 'member';
