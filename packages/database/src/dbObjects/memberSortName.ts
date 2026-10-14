import type { DbObjectGroup } from "./types.ts";

const SORT_NAME_BODY = `
SELECT lower(coalesce(
  nullif(btrim(regexp_replace(p_name, '\\s+', ' ', 'g')), ''),
  nullif(btrim(regexp_replace(coalesce(p_first_name, '') || ' ' || coalesce(p_last_name, ''), '\\s+', ' ', 'g')), ''),
  'Unknown member'
))
`;

const FILL_MEMBER_BODY = `
BEGIN
  NEW."sortName" := coalesce(
    (SELECT member_sort_name(u."name", u."firstName", u."lastName") FROM "user" u WHERE u."id" = NEW."userId"),
    ''
  );

  RETURN NEW;
END;
`;

const FOLLOW_USER_BODY = `
DECLARE
  v_sort_name text := member_sort_name(NEW."name", NEW."firstName", NEW."lastName");
BEGIN
  UPDATE "member" SET "sortName" = v_sort_name
  WHERE "userId" = NEW."id" AND "sortName" IS DISTINCT FROM v_sort_name;

  RETURN NULL;
END;
`;

export const MEMBER_SORT_NAME: DbObjectGroup = {
  id: "member_sort_name",
  functions: [
    {
      name: "member_sort_name",
      args: "p_name text, p_first_name text, p_last_name text",
      returns: "text",
      language: "sql",
      volatility: "IMMUTABLE",
      body: SORT_NAME_BODY,
    },
    {
      name: "member_sort_name_fill",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: FILL_MEMBER_BODY,
    },
    {
      name: "member_sort_name_follow_user",
      args: "",
      returns: "trigger",
      language: "plpgsql",
      body: FOLLOW_USER_BODY,
    },
  ],
  triggers: [
    {
      name: "member_sort_name_on_member",
      table: "member",
      timing: "BEFORE",
      events: ["INSERT", "UPDATE"],
      updateOf: ["userId"],
      forEach: "ROW",
      functionName: "member_sort_name_fill",
    },
    {
      name: "member_sort_name_on_user",
      table: "user",
      timing: "AFTER",
      events: ["UPDATE"],
      updateOf: ["name", "firstName", "lastName"],
      forEach: "ROW",
      when: `OLD."name" IS DISTINCT FROM NEW."name"
    OR OLD."firstName" IS DISTINCT FROM NEW."firstName"
    OR OLD."lastName" IS DISTINCT FROM NEW."lastName"`,
      functionName: "member_sort_name_follow_user",
    },
  ],
  checks: [],
  partialIndexes: [],
};
