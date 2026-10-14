import type { DbObjectGroup } from "./types.ts";

export const MEMBER_ACTOR_PROFILE: DbObjectGroup = {
  id: "member_actor_profile",
  functions: [
    {
      name: "member_actor_profile_insert",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: `
BEGIN
  IF NEW."kind" = 'member' THEN
    SELECT COALESCE(NULLIF(btrim(u."name"), ''), NULLIF(concat_ws(' ', NULLIF(btrim(u."firstName"), ''), NULLIF(btrim(u."lastName"), '')), ''), 'Unknown member') INTO NEW."displayName"
    FROM "member" m JOIN "user" u ON u."id" = m."userId"
    WHERE m."id" = NEW."memberId";
  END IF;
  RETURN NEW;
END;
`,
    },
    {
      name: "member_actor_profile_update",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: `
BEGIN
  UPDATE "Actor" a SET "displayName" = COALESCE(NULLIF(btrim(NEW."name"), ''), NULLIF(concat_ws(' ', NULLIF(btrim(NEW."firstName"), ''), NULLIF(btrim(NEW."lastName"), '')), ''), 'Unknown member')
  FROM "member" m
  WHERE a."memberId" = m."id" AND m."userId" = NEW."id" AND a."kind" = 'member';
  RETURN NULL;
END;
`,
    },
  ],
  triggers: [
    {
      name: "member_actor_profile_insert_trigger",
      table: "Actor",
      timing: "BEFORE",
      events: ["INSERT"],
      forEach: "ROW",
      functionName: "member_actor_profile_insert",
    },
    {
      name: "member_actor_profile_update_trigger",
      table: "user",
      timing: "AFTER",
      events: ["UPDATE"],
      updateOf: ["name", "firstName", "lastName"],
      forEach: "ROW",
      when: '(OLD."name", OLD."firstName", OLD."lastName") IS DISTINCT FROM (NEW."name", NEW."firstName", NEW."lastName")',
      functionName: "member_actor_profile_update",
    },
  ],
  checks: [],
  partialIndexes: [],
};
