import type { ApplyConnection, MirrorResult } from "#connect/reintersect/types";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { markConnectApply } from "@reintersect/effect/utils";
import { Array, Effect, Option, Schema } from "effect";
import { skipped } from "#connect/reintersect/mirror";
import { ConnectApplyRetryableError, ConnectApplyRowTerminalError } from "#connect/types";

const LockedDeliveryRows = Schema.Array(Schema.Struct({ state: Schema.String }));

export const retryable = (code: string) => () => new ConnectApplyRetryableError({ code });

export const rowTerminal = (code: string) => () => new ConnectApplyRowTerminalError({ code });

export const prismaApplyFailures = {
  PrismaConnectionError: retryable("database_unavailable"),
  PrismaTransactionConflictError: retryable("transaction_conflict"),
  PrismaUniqueConstraintError: retryable("write_conflict"),
  PrismaRecordNotFoundError: rowTerminal("record_missing"),
  PrismaValueTooLongError: rowTerminal("value_too_long"),
  PrismaForeignKeyConstraintError: rowTerminal("foreign_key_violation"),
  PrismaDbConstraintError: rowTerminal("constraint_violation"),
  PrismaInputValidationError: rowTerminal("invalid_input"),
  PrismaMissingRequiredValueError: rowTerminal("missing_value"),
  PrismaRelationViolationError: rowTerminal("relation_violation"),
  PrismaRelatedRecordNotFoundError: rowTerminal("related_record_missing"),
  PrismaValueOutOfRangeError: rowTerminal("value_out_of_range"),
};

export const loadApplyConnection = Effect.fn("connect.loadApplyConnection")(function* (
  connectionId: string,
) {
  const db = yield* PrismaService;

  const row = yield* db.teamConnection
    .findUnique({
      where: { id: connectionId },
      select: {
        id: true,
        hostPeerId: true,
        createdByMemberId: true,
        secret: { select: { linkNonce: true } },
      },
    })
    .pipe(Effect.map(Option.fromNullable));

  return yield* Option.match(row, {
    onNone: () => Effect.fail(new ConnectApplyRowTerminalError({ code: "connection_missing" })),
    onSome: ({ secret, ...connection }) =>
      Option.match(Option.fromNullable(secret), {
        onNone: () =>
          Effect.fail(new ConnectApplyRowTerminalError({ code: "connection_secret_missing" })),
        onSome: ({ linkNonce }) => Effect.succeed<ApplyConnection>({ ...connection, linkNonce }),
      }),
  });
});

const lockDelivery = Effect.fn("connect.lockDelivery")(function* (deliveryId: bigint) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(
    Prisma.sql`SELECT "state"::text AS "state" FROM "ConnectDelivery" WHERE "id" = ${deliveryId.toString()}::bigint FOR UPDATE SKIP LOCKED`,
  );
  const locked = yield* Schema.decodeUnknown(LockedDeliveryRows)(rows).pipe(Effect.orDie);

  return Option.map(Array.head(locked), ({ state }) => state);
});

export interface ApplyTransactionOptions<A, E, R> {
  readonly deliveryId: bigint;
  readonly notPending: (skip: MirrorResult) => A;
  readonly write: (tx: Prisma.TransactionClient) => Effect.Effect<A, E, R>;
}

export const inApplyTransaction = <A, E, R>({
  deliveryId,
  notPending,
  write,
}: ApplyTransactionOptions<A, E, R>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.$transaction(
      Effect.gen(function* () {
        const tx = yield* Effect.serviceOptional(PrismaTransactionClientService).pipe(Effect.orDie);

        yield* markConnectApply;

        const state = yield* lockDelivery(deliveryId);

        if (Option.isNone(state)) {
          return yield* new ConnectApplyRetryableError({ code: "delivery_locked" });
        }

        if (state.value !== "pending") return notPending(skipped("not_pending"));

        return yield* write(tx);
      }),
    );
  });
