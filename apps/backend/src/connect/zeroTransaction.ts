import type {
  AST,
  Format,
  HumanReadable,
  LiveSchema,
  Row,
  Transaction,
  ZeroSchema,
} from "@reintersect/database/zero";
import type {
  DBConnection,
  DBTransaction,
  ServerSchema,
} from "@reintersect/database/zero/internals";
import { PrismaTransactionClientService } from "@reintersect/database";
import { executePostgresQuery, ZQLDatabase } from "@reintersect/database/zero/server";
import {
  createTransactionLayer,
  type TransactionService,
} from "@reintersect/effect/clientServices";
import { deferredJobStore } from "@reintersect/effect/utils";
import { schema } from "@reintersect/zero";
import { Cause, type Context, Effect, Runtime } from "effect";

type PrismaTransactionClient = Context.Tag.Service<typeof PrismaTransactionClientService>;

class OpenPrismaTransaction implements DBTransaction<PrismaTransactionClient> {
  readonly wrappedTransaction: PrismaTransactionClient;

  constructor(tx: PrismaTransactionClient) {
    this.wrappedTransaction = tx;
  }

  runQuery<TReturn>(
    ast: AST,
    format: Format,
    zeroSchema: ZeroSchema,
    serverSchema: ServerSchema,
  ): Promise<HumanReadable<TReturn>> {
    return executePostgresQuery<TReturn>(this, ast, format, zeroSchema, serverSchema);
  }

  async query(sql: string, params: unknown[]) {
    return await this.wrappedTransaction.$queryRawUnsafe<Row[]>(sql, ...params);
  }
}

class OpenPrismaConnection implements DBConnection<PrismaTransactionClient> {
  readonly #tx: PrismaTransactionClient;

  constructor(tx: PrismaTransactionClient) {
    this.#tx = tx;
  }

  async transaction<T>(fn: (tx: DBTransaction<PrismaTransactionClient>) => Promise<T>) {
    return await fn(new OpenPrismaTransaction(this.#tx));
  }
}

export const runZeroInPrismaTransaction = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const prismaTx = yield* Effect.serviceOptional(PrismaTransactionClientService).pipe(
      Effect.orDie,
    );
    const runtime = yield* Effect.runtime<Exclude<R, TransactionService>>();

    const deferred: Effect.Effect<unknown, unknown, never>[] = [];
    const database = new ZQLDatabase(new OpenPrismaConnection(prismaTx), {
      ...schema,
      enableLegacyQueries: false,
      enableLegacyMutators: false,
    });

    const exit = yield* Effect.promise(() =>
      deferredJobStore.run(deferred, () =>
        database.transaction((tx) =>
          Runtime.runPromiseExit(runtime)(
            effect.pipe(
              Effect.provide(createTransactionLayer(tx as unknown as Transaction<LiveSchema>)),
            ),
          ),
        ),
      ),
    );

    const value = yield* exit;

    return { value, deferred };
  });

export const runDeferredAfterCommit = (deferred: ReadonlyArray<Effect.Effect<unknown, unknown>>) =>
  Effect.forEach(
    deferred,
    (effect) =>
      effect.pipe(
        Effect.catchAllCause((cause) =>
          Effect.logError("Deferred connect effect failed after commit", {
            cause: Cause.pretty(cause),
          }),
        ),
      ),
    { discard: true },
  ).pipe(Effect.withSpan("connect.deferred", { attributes: { count: deferred.length } }));
