import type { ServerDbTransaction } from "@reintersect/zero/server";
import type { LayersProvidedByMainLive } from "#effects";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { type RowLockTarget, TransactionService } from "@reintersect/effect/clientServices";
import { Effect, Ref, Schema } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { activityServerMutators } from "#mutations/server/activity";
import { defineServerEffectMutator } from "#zero/effect/server";

const AT = Date.UTC(2026, 9, 12, 8);

const LANDED = {
  reason: "repliedToYou",
  tier: "needsYou",
  actorId: null,
  at: AT + 60_000,
  sourceKey: "signal-during-bulk",
  target: null,
  verb: "reply",
} as const;

type MutatorRequirements = LayersProvidedByMainLive | TransactionService | ServerDbTransaction;

const signalOnFirstLock = (rowId: string, landed: Ref.Ref<boolean>) =>
  Effect.updateService(TransactionService, (service) => ({
    ...service,
    lockForUpdate: (target: RowLockTarget) =>
      Effect.gen(function* () {
        if (target.table === "ActivityItem" && !(yield* Ref.getAndSet(landed, true))) {
          yield* service.mutate.activityItem.update({
            id: rowId,
            unread: true,
            lastEventAt: LANDED.at,
            reasons: [LANDED],
          });
        }
        yield* service.lockForUpdate(target);
      }),
  }));

const runWithSignal = <E, R extends MutatorRequirements>(
  rowId: string,
  run: () => Effect.Effect<unknown, E, R>,
) =>
  Effect.gen(function* () {
    const landed = yield* Ref.make(false);
    const mutator = defineServerEffectMutator(Schema.Struct({}), () =>
      run().pipe(signalOnFirstLock(rowId, landed), Effect.asVoid),
    );

    yield* runMutator(mutator, { args: {}, ctx: BRUNO_CTX });
  });

describe("[zero.server] activity bulk actions under a concurrent signal", () => {
  it.effect(
    "keeps a signal that lands between the bulk read and the write",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* db.activityItem.create({
          data: {
            id,
            memberId: BRUNO_MEMBER_ID,
            subjectKey: "agentChat:race",
            subjectKind: "agentChat",
            subjectId: "race",
            tier: "worthKnowing",
            reason: "agentDone",
            reasonAt: new Date(AT),
            lastEventAt: new Date(AT),
            unread: false,
          },
        });

        yield* runWithSignal(id, () =>
          activityServerMutators.deleteAllRead.effect({ args: { id: createId() }, ctx: BRUNO_CTX }),
        );

        const row = yield* db.activityItem.findUniqueOrThrow({ where: { id } });

        expect(row).toMatchObject({ unread: true, deletedAt: null });
        expect(row.reasons).toContainEqual(
          expect.objectContaining({ sourceKey: LANDED.sourceKey }),
        );
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
