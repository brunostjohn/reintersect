import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect } from "effect";

interface DropNoteFromInitiationsOptions {
  readonly memoryId: string;
}

export const dropNoteFromInitiations = Effect.fn("calls.dropNoteFromInitiations")(function* ({
  memoryId,
}: DropNoteFromInitiationsOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "memory.id": memoryId });

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.$queryRaw(
        Prisma.sql`SELECT "id" FROM "MemberAgentInitiation" WHERE "status" = 'pending' AND ${memoryId} = ANY("memoryIds") FOR UPDATE`,
      );

      const initiations = yield* db.memberAgentInitiation.findMany({
        where: { status: "pending", memoryIds: { has: memoryId } },
        select: { id: true, trigger: true, memoryIds: true },
      });

      yield* Effect.forEach(
        initiations,
        ({ id, trigger, memoryIds }) => {
          const remaining = Array.filter(memoryIds, (kept) => kept !== memoryId);

          return Effect.if(Array.isEmptyReadonlyArray(remaining) && trigger === "call_note", {
            onTrue: () => db.memberAgentInitiation.deleteMany({ where: { id } }),
            onFalse: () =>
              db.memberAgentInitiation.updateMany({
                where: { id },
                data: { memoryIds: remaining },
              }),
          });
        },
        { discard: true },
      );
    }),
  );
});
