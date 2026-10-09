import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { PgliteTestService } from "@reintersect/zero/test";
import { Array, Effect, MutableRef, Option } from "effect";
import { vi } from "vitest";
import { RevokeWorkspacePublicLinks } from "#jobs/revokeWorkspacePublicLinks";
import {
  LATER_LINK,
  OTHER_WORKSPACE_LINK,
  RevokeTestLayer,
  SHARED_AT,
  SHARED_LATER_AT,
  STALE_AT,
  SWITCHED_OFF_AT,
  seedSharedPages,
} from "#publicLinks/revokeTestFixtures";

const recordStatements = Effect.gen(function* () {
  const { pglite } = yield* PgliteTestService;

  const query = pglite.query.bind(pglite);
  const transaction = pglite.transaction.bind(pglite);
  const statements = MutableRef.make(Array.empty<string>());
  const record = (sql: string) => MutableRef.update(statements, Array.append(sql));

  yield* Effect.sync(() => {
    vi.spyOn(pglite, "query").mockImplementation((sql, params, options) => {
      record(sql);
      return query(sql, params, options);
    });
    vi.spyOn(pglite, "transaction").mockImplementation((callback) =>
      transaction((tx) =>
        callback({
          ...tx,
          query: (sql, params, options) => {
            record(sql);
            return tx.query(sql, params, options);
          },
        }),
      ),
    );
  });

  return () => MutableRef.get(statements);
});

const DELETE_PUBLIC_LINKS = /^\s*DELETE\s+FROM\s+(?:"\w+"\.)?"PublicLink"\s/u;

const UPDATE_CALLS = /^\s*UPDATE\s+(?:"\w+"\.)?"Call"\s/u;

const statementsMatching = (statements: ReadonlyArray<string>, pattern: RegExp) =>
  Array.filter(statements, (sql) => pattern.test(sql));

const run = RevokeWorkspacePublicLinks.run(
  { organizationId: REINTERSECT_ORG_ID, sharedBefore: SWITCHED_OFF_AT },
  Option.none(),
);

describe("RevokeWorkspacePublicLinks", () => {
  it.effect(
    "deletes the links and clears the recap tokens shared before the switch, one statement each",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedSharedPages;
        const statements = yield* recordStatements;

        yield* run;
        yield* run;

        const remaining = yield* db.publicLink.findMany({
          orderBy: { token: "asc" },
          select: { token: true },
        });
        const calls = yield* db.call.findMany({
          where: { id: { in: ["call-shared", "call-late", "call-elsewhere"] } },
          orderBy: { id: "asc" },
          select: {
            id: true,
            recapShareToken: true,
            recapSharedAt: true,
            recapSharedById: true,
            updatedAt: true,
          },
        });

        expect(statementsMatching(statements(), DELETE_PUBLIC_LINKS)).toHaveLength(2);
        expect(statementsMatching(statements(), UPDATE_CALLS)).toHaveLength(2);
        expect(remaining).toStrictEqual([
          { token: LATER_LINK.token },
          { token: OTHER_WORKSPACE_LINK.token },
        ]);
        expect(
          Array.map(calls, ({ updatedAt, recapSharedById, ...call }) => ({
            ...call,
            sharedBy: recapSharedById !== null,
            bumped: updatedAt > STALE_AT,
          })),
        ).toStrictEqual([
          {
            id: "call-elsewhere",
            recapShareToken: "recap-call-elsewhere",
            recapSharedAt: SHARED_AT,
            sharedBy: true,
            bumped: false,
          },
          {
            id: "call-late",
            recapShareToken: "recap-call-late",
            recapSharedAt: SHARED_LATER_AT,
            sharedBy: true,
            bumped: false,
          },
          {
            id: "call-shared",
            recapShareToken: null,
            recapSharedAt: null,
            sharedBy: false,
            bumped: true,
          },
        ]);
      }).pipe(Effect.provide(RevokeTestLayer)),
  );
});
