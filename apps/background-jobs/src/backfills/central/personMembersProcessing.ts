import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { normalizePersonName } from "@reintersect/effect/schema";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { ENSURE_ROWS_PER_STEP, ensureWorkspaceRowsStep } from "./ensureRowsStep";

const ensureMemberPersons = Effect.fn("backfills.personMembers.ensure")(function* (
  ids: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { id: { in: [...ids] }, person: null },
    select: {
      id: true,
      organizationId: true,
      user: { select: { name: true, firstName: true, lastName: true, email: true } },
    },
  });
  const rows = Array.map(members, ({ id, organizationId, user }) => {
    const name = userDisplayName(user);

    return {
      kind: "member" as const,
      memberId: id,
      organizationId,
      name,
      normalizedName: normalizePersonName(name),
      email: user.email.toLowerCase(),
    };
  });

  if (rows.length === 0) return 0;

  const claimed = yield* db.$executeRaw(Prisma.sql`
    UPDATE "Person" AS person
    SET "kind" = 'member',
        "memberId" = claim."memberId",
        "name" = claim."name",
        "normalizedName" = claim."normalizedName",
        "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(rows, ({ memberId }) => memberId)}::text[],
      ${Array.map(rows, ({ organizationId }) => organizationId)}::text[],
      ${Array.map(rows, ({ email }) => email)}::text[],
      ${Array.map(rows, ({ name }) => name)}::text[],
      ${Array.map(rows, ({ normalizedName }) => normalizedName)}::text[]
    ) AS claim("memberId", "organizationId", "email", "name", "normalizedName")
    WHERE person."organizationId" = claim."organizationId"
      AND person."email" = claim."email"
      AND person."kind" = 'external'
      AND person."memberId" IS NULL
      AND person."mergedIntoId" IS NULL
  `);
  const created = yield* db.person.createMany({ data: rows, skipDuplicates: true });
  const unplaced = yield* db.member.findMany({
    where: { id: { in: Array.map(rows, ({ memberId }) => memberId) }, person: null },
    select: { id: true },
  });
  const missing = Array.filter(rows, ({ memberId }) =>
    Array.some(unplaced, ({ id }) => id === memberId),
  );
  const emailless = yield* db.person
    .createMany({
      data: Array.map(missing, (row) => ({ ...row, email: null })),
      skipDuplicates: true,
    })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(missing)));

  return (
    claimed +
    created.count +
    Option.match(emailless, { onNone: () => 0, onSome: ({ count }) => count })
  );
});

export const processWorkspacePersonMembers = Effect.fn("backfills.personMembers.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    return yield* ensureWorkspaceRowsStep({
      request,
      page: ({ organizationId, cutoff, afterId }) =>
        db.member.findMany({
          where: { organizationId, person: null, createdAt: { lte: cutoff }, id: afterId },
          select: { id: true },
          orderBy: { id: "asc" },
          take: ENSURE_ROWS_PER_STEP,
        }),
      ensure: ensureMemberPersons,
    });
  },
);
