import type { Schema as LiveSchema, Transaction } from "@reintersect/database/zero";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { describe, expect } from "vitest";
import { createTransactionLayer, TransactionService } from "./zeroTxn";

interface RecordedQuery {
  readonly sql: string;
  readonly params: unknown[];
}

const transactionAt = (location: "client" | "server", recorded: RecordedQuery[]) =>
  ({
    location,
    clientID: "client_1",
    mutationID: 1,
    reason: "authoritative",
    mutate: {},
    dbTransaction: {
      query: (sql: string, params: unknown[]) => {
        recorded.push({ sql, params });

        return Promise.resolve([]);
      },
    },
  }) as unknown as Transaction<LiveSchema>;

const lockTeam = Effect.flatMap(TransactionService, (tx) =>
  tx.lockForUpdate({ table: "Team", id: "team_1" }),
);

describe("lockForUpdate", () => {
  it.effect("takes a row lock on the server transaction", () =>
    Effect.gen(function* () {
      const recorded: RecordedQuery[] = [];

      yield* lockTeam.pipe(
        Effect.provide(createTransactionLayer(transactionAt("server", recorded))),
      );

      expect(recorded).toEqual([
        { sql: 'SELECT 1 FROM "Team" WHERE "id" = $1 FOR NO KEY UPDATE', params: ["team_1"] },
      ]);
    }),
  );

  it.effect("does nothing in a client transaction", () =>
    Effect.gen(function* () {
      const recorded: RecordedQuery[] = [];

      yield* lockTeam.pipe(
        Effect.provide(createTransactionLayer(transactionAt("client", recorded))),
      );

      expect(recorded).toEqual([]);
    }),
  );
});
