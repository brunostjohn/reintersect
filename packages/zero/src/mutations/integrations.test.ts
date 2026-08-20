import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { integrationsClientMutators } from "#mutations/index";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

describe("[zero.client] integrations.disconnect", () => {
  it.effect(
    "should delete the caller's connection for that provider",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.integrationConnection.create({
          data: { memberId: BRUNO_MEMBER_ID, provider: "Github" },
        });

        const mutatorResult = yield* runMutator(integrationsClientMutators.disconnect, {
          args: { provider: "Github" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const remaining = yield* db.integrationConnection.findMany({
          where: { memberId: BRUNO_MEMBER_ID },
        });

        expect(remaining).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should leave the caller's other providers connected",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.integrationConnection.create({
          data: { memberId: BRUNO_MEMBER_ID, provider: "Github" },
        });
        yield* db.integrationConnection.create({
          data: { memberId: BRUNO_MEMBER_ID, provider: "Linear" },
        });

        yield* runMutator(integrationsClientMutators.disconnect, {
          args: { provider: "Github" },
          ctx: BRUNO_CTX,
        });

        const remaining = yield* db.integrationConnection.findMany({
          where: { memberId: BRUNO_MEMBER_ID },
        });

        expect(remaining.map(({ provider }) => provider)).toStrictEqual(["Linear"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should refuse to delete another member's connection",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.integrationConnection.create({
          data: { memberId: FABIA_MEMBER_ID, provider: "Github" },
        });

        const mutatorResult = yield* runMutator(integrationsClientMutators.disconnect, {
          args: { provider: "Github" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const survivors = yield* db.integrationConnection.findMany({
          where: { memberId: FABIA_MEMBER_ID },
        });

        expect(survivors).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when the provider is not connected",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(integrationsClientMutators.disconnect, {
          args: { provider: "Linear" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
