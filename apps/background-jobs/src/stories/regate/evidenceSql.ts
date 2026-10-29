import { Prisma } from "@reintersect/database/generatedClient";

export const citedRefs = (pairs: string) => Prisma.sql`
  cited AS (
    SELECT entry."kind", entry."id"
    FROM jsonb_to_recordset(${pairs}::jsonb) AS entry("kind" text, "id" text)
  )
`;

export const citesAny = (column: string) => {
  const refs = Prisma.raw(column);

  return Prisma.sql`EXISTS (
    SELECT 1
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(${refs}) = 'array' THEN ${refs} ELSE '[]'::jsonb END
    ) AS ref(value)
    JOIN cited ON cited."kind" = ref.value->>'kind' AND cited."id" = ref.value->>'id'
  )`;
};
