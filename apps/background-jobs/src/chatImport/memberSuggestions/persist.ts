import type { MemberSuggestion } from "#chatImport/memberSuggestions/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";

const openImport = (importId: string) => Prisma.sql`
  EXISTS (
    SELECT 1 FROM "ChatImport" AS i
    WHERE i."id" = ${importId} AND i."status" = 'active' AND i."peopleConfirmedAt" IS NULL
  )
`;

interface PersistMemberSuggestionsOptions {
  readonly importId: string;
  readonly suggestions: ReadonlyArray<MemberSuggestion>;
}

export const persistMemberSuggestions = Effect.fn("chatImport.memberSuggestions.persist")(
  function* ({ importId, suggestions }: PersistMemberSuggestionsOptions) {
    const db = yield* PrismaService;

    const personIds = Array.map(suggestions, ({ personId }) => personId);
    const memberIds = Array.map(suggestions, ({ memberId }) => memberId);

    return yield* db.$transaction(
      Effect.gen(function* () {
        const cleared = yield* db.$executeRaw(Prisma.sql`
          UPDATE "ChatImportPerson" AS p
          SET "suggestedMemberId" = NULL,
            "updatedAt" = (now() AT TIME ZONE 'UTC')
          WHERE p."importId" = ${importId}
            AND p."suggestedMemberId" IS NOT NULL
            AND NOT (p."id" = ANY(${personIds}::text[]))
            AND ${openImport(importId)}
        `);
        const suggested = yield* db.$executeRaw(Prisma.sql`
          UPDATE "ChatImportPerson" AS p
          SET "suggestedMemberId" = v.member_id,
            "updatedAt" = (now() AT TIME ZONE 'UTC')
          FROM unnest(${personIds}::text[], ${memberIds}::text[]) AS v(person_id, member_id)
          WHERE p."importId" = ${importId}
            AND p."id" = v.person_id
            AND p."matchedMemberId" IS NULL
            AND p."suggestedMemberId" IS DISTINCT FROM v.member_id
            AND NOT EXISTS (
              SELECT 1 FROM "ChatImportPerson" AS taken
              WHERE taken."importId" = ${importId} AND taken."matchedMemberId" = v.member_id
            )
            AND ${openImport(importId)}
        `);
        const pending = yield* db.chatImportPerson.count({
          where: { importId, suggestedMemberId: { not: null }, matchedMemberId: null },
        });
        const open = yield* db.chatImport.count({
          where: { id: importId, status: "active", peopleConfirmedAt: null },
        });

        yield* Effect.annotateCurrentSpan({
          "chat_import.id": importId,
          "chat_import.suggestions_cleared": cleared,
          "chat_import.suggestions_written": suggested,
          "chat_import.suggestions_pending": pending,
        });

        return { open: open > 0, pending };
      }),
    );
  },
);
