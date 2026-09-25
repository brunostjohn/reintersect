import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, pipe } from "effect";

const MEMBER_BATCH_SIZE = 500;

interface BackfillState {
  cursor: string | null;
  done: boolean;
  scanned: number;
  created: number;
}

export interface MemberActorBackfillResult {
  scanned: number;
  created: number;
}

export const backfillMemberActors = Effect.gen(function* () {
  const db = yield* PrismaService;
  const initialState: BackfillState = { cursor: null, done: false, scanned: 0, created: 0 };

  const finalState = yield* Effect.iterate(initialState, {
    while: ({ done }) => !done,
    body: Effect.fn("memberActorsBackfill.page")(function* (state: BackfillState) {
      const members = yield* db.member.findMany({
        where: {
          actor: null,
          ...(state.cursor === null ? {} : { id: { gt: state.cursor } }),
        },
        select: { id: true, createdAt: true },
        orderBy: { id: "asc" },
        take: MEMBER_BATCH_SIZE,
      });

      const inserted = yield* db.actor.createMany({
        data: pipe(
          members,
          Array.map((member) => ({
            id: member.id,
            kind: "member" as const,
            memberId: member.id,
            createdAt: member.createdAt,
          })),
        ),
        skipDuplicates: true,
      });
      const scanned = state.scanned + members.length;
      const created = state.created + inserted.count;

      yield* Effect.logInfo("Backfilled member actor page", { scanned, created });

      return {
        cursor: pipe(
          members,
          Array.last,
          Option.map((member) => member.id),
          Option.getOrNull,
        ),
        done: members.length < MEMBER_BATCH_SIZE,
        scanned,
        created,
      };
    }),
  });

  yield* Effect.annotateCurrentSpan({ scanned: finalState.scanned, created: finalState.created });

  return {
    scanned: finalState.scanned,
    created: finalState.created,
  } satisfies MemberActorBackfillResult;
}).pipe(Effect.withSpan("memberActorsBackfill"));
