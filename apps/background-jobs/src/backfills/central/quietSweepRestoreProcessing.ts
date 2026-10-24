import type { Prisma } from "@reintersect/database";
import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option } from "effect";
import { workspaceFilter } from "./mediaDiscovery";

const CHANGE_SELECT = {
  id: true,
  fromPhase: true,
  toPhase: true,
  fromStatusId: true,
  cause: true,
  source: true,
  createdAt: true,
} satisfies Prisma.ConversationStatusChangeSelect;

type ChangeRow = Prisma.ConversationStatusChangeGetPayload<{ select: typeof CHANGE_SELECT }>;

const SWEPT_CARD_SELECT = {
  id: true,
  createdAt: true,
  post: { select: { currentDecisionId: true } },
  statusChanges: {
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 2,
    select: CHANGE_SELECT,
  },
} satisfies Prisma.ConversationCardSelect;

type SweptCard = Prisma.ConversationCardGetPayload<{ select: typeof SWEPT_CARD_SELECT }>;

type SweptPhase = "done" | "decided";

interface Restore {
  readonly cardId: string;
  readonly sweepId: string;
  readonly phase: SweptPhase;
  readonly circleStatusId: string | null;
  readonly phaseSource: ChangeRow["source"];
  readonly phaseChangedAt: Date;
}

const isSweptPhase = (phase: ChangeRow["fromPhase"]): phase is SweptPhase =>
  phase === "done" || phase === "decided";

const sweptFrom = (change: ChangeRow, cutoff: Date) =>
  Option.filter(
    Option.liftPredicate(change.fromPhase, isSweptPhase),
    () =>
      change.toPhase === "quiet" && change.cause === "quiet_sweep" && change.createdAt <= cutoff,
  );

const restoreOf = (card: SweptCard, cutoff: Date) =>
  Option.flatMap(Array.head(card.statusChanges), (sweep) =>
    Option.map(
      Option.filter(
        sweptFrom(sweep, cutoff),
        (phase) => phase !== "decided" || card.post.currentDecisionId !== null,
      ),
      (phase): Restore => {
        const before = Array.get(card.statusChanges, 1);

        return {
          cardId: card.id,
          sweepId: sweep.id,
          phase,
          circleStatusId: sweep.fromStatusId,
          phaseSource: Option.match(before, {
            onNone: () => "machine" as const,
            onSome: ({ source }) => source,
          }),
          phaseChangedAt: Option.match(before, {
            onNone: () => card.createdAt,
            onSome: ({ createdAt }) => createdAt,
          }),
        };
      },
    ),
  );

export const restoreSweptConversations = Effect.fn("backfills.quietSweepRestore.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("teamId", request.target.id);

    const circle = yield* db.team
      .findFirst({
        where: { AND: [{ id: request.target.id }, { orgId: workspaceFilter(request.scope) }] },
        select: { id: true },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(circle)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
    }

    const cards = yield* db.conversationCard.findMany({
      where: { teamId: circle.value.id, phase: "quiet" },
      select: SWEPT_CARD_SELECT,
    });
    const restores = Array.filterMap(cards, (card) => restoreOf(card, request.cutoff));

    if (!Array.isNonEmptyReadonlyArray(restores)) {
      return { status: "skipped", reason: "nothing_swept" } as const;
    }

    const now = new Date(yield* Clock.currentTimeMillis);
    const restored = yield* Effect.forEach(restores, (restore) =>
      db.$transaction(
        Effect.gen(function* () {
          const { count } = yield* db.conversationCard.updateMany({
            where: { id: restore.cardId, phase: "quiet" },
            data: {
              phase: restore.phase,
              circleStatusId: restore.circleStatusId,
              phaseSource: restore.phaseSource,
              phaseChangedAt: restore.phaseChangedAt,
              updatedAt: now,
            },
          });

          if (count === 0) return false;

          yield* db.conversationStatusChange.delete({ where: { id: restore.sweepId } });

          return true;
        }),
      ),
    );
    const restoredCount = Array.filter(restored, Boolean).length;

    return {
      status: "succeeded",
      metrics: {
        restored: restoredCount,
        done: Array.filter(restores, ({ phase }) => phase === "done").length,
        decided: Array.filter(restores, ({ phase }) => phase === "decided").length,
      },
    } as const;
  },
);
