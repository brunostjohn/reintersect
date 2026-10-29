import type {
  AST,
  Format,
  HumanReadable,
  Schema as LiveSchema,
  Row,
  Transaction,
  ZeroSchema,
} from "@reintersect/database/zero";
import type {
  DBConnection,
  DBTransaction,
  ServerSchema,
} from "@reintersect/database/zero/internals";
import type { CircleChatServerLog } from "@reintersect/zero/mutations";
import { PrismaClientService, PrismaTransactionClientService } from "@reintersect/database";
import { executePostgresQuery, ZQLDatabase } from "@reintersect/database/zero/server";
import {
  createTransactionLayer,
  type TransactionService,
} from "@reintersect/effect/clientServices";
import { deferredJobStore, withDeferredStore } from "@reintersect/effect/utils";
import { schema } from "@reintersect/zero";
import { type ServerDbTransaction, serverTransactionContext } from "@reintersect/zero/server";
import { type Context, Effect, Exit, Runtime } from "effect";

type PrismaClient = Context.Tag.Service<typeof PrismaClientService>;

type PrismaTransactionClient = Context.Tag.Service<typeof PrismaTransactionClientService>;

type ProvidedInTransaction =
  | TransactionService
  | PrismaTransactionClientService
  | ServerDbTransaction
  | CircleChatServerLog;

class SharedPrismaTransaction implements DBTransaction<PrismaTransactionClient> {
  constructor(readonly wrappedTransaction: PrismaTransactionClient) {}

  runQuery<TReturn>(
    ast: AST,
    format: Format,
    zeroSchema: ZeroSchema,
    serverSchema: ServerSchema,
  ): Promise<HumanReadable<TReturn>> {
    return executePostgresQuery<TReturn>(this, ast, format, zeroSchema, serverSchema);
  }

  query(sql: string, params: unknown[]) {
    return this.wrappedTransaction.$queryRawUnsafe<Row[]>(sql, ...params);
  }
}

class SharedPrismaConnection implements DBConnection<PrismaTransactionClient> {
  constructor(readonly prisma: PrismaClient) {}

  transaction<T>(callback: (tx: DBTransaction<PrismaTransactionClient>) => Promise<T>) {
    return this.prisma.$transaction((prismaTx) => callback(new SharedPrismaTransaction(prismaTx)));
  }
}

class RolledBack {
  constructor(readonly exit: Exit.Exit<unknown, unknown>) {}
}

export const runInServerTransaction = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const prisma = yield* PrismaClientService;
    const runtime = yield* Effect.runtime<Exclude<R, ProvidedInTransaction>>();

    const deferred: Effect.Effect<unknown, unknown, never>[] = [];
    const database = new ZQLDatabase(new SharedPrismaConnection(prisma), {
      ...schema,
      enableLegacyQueries: false,
      enableLegacyMutators: false,
    });
    const exit = yield* Effect.promise(() =>
      deferredJobStore.run(deferred, () =>
        database
          .transaction(async (tx) => {
            const settled = await Runtime.runPromiseExit(runtime)(
              withDeferredStore(
                effect.pipe(
                  Effect.provide(createTransactionLayer(tx as unknown as Transaction<LiveSchema>)),
                  Effect.provide(serverTransactionContext(tx)),
                  Effect.provideService(
                    PrismaTransactionClientService,
                    tx.dbTransaction.wrappedTransaction,
                  ),
                ) as Effect.Effect<A, E, Exclude<R, ProvidedInTransaction>>,
              ),
            );

            if (Exit.isFailure(settled)) throw new RolledBack(settled);

            return settled;
          })
          .catch((error: unknown) => {
            if (error instanceof RolledBack) return error.exit as Exit.Exit<A, E>;

            throw error;
          }),
      ),
    );

    yield* Effect.forEach(deferred, (deferredEffect) => deferredEffect, { discard: true }).pipe(
      Effect.when(() => Exit.isSuccess(exit)),
    );

    return yield* exit;
  });
