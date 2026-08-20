import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { ComposioConnectedAccountsCause, ComposioError } from "@reintersect/effect/errors";
import { Composio } from "@reintersect/effect/services";
import { Effect, Exit, Layer, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { integrationsServerMutators } from "#mutations/server/integrations";

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const unlinkFailure = () =>
  new ComposioError({
    cause: new ComposioConnectedAccountsCause({
      message: "boom",
      operation: "connectedAccounts.delete",
      originalError: Option.some(new Error("secret upstream detail")),
    }),
  });

interface ComposioStubOptions {
  readonly unlinked: string[];
  readonly deleteFails?: boolean;
}

const composioStub = ({ unlinked, deleteFails = false }: ComposioStubOptions) =>
  Layer.succeed(Composio, {
    connectedAccounts: {
      delete: (id: string) => {
        unlinked.push(id);

        return deleteFails ? Effect.fail(unlinkFailure()) : Effect.succeed({ success: true });
      },
    },
  } as unknown as Composio);

describe("[zero.server] integrations.disconnect", () => {
  it.effect(
    "should delete the row and unlink the shared Composio account",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const unlinked: string[] = [];

        yield* db.integrationConnection.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            provider: "Github",
            composioConnectedAccountId: "ca_shared_1",
          },
        });

        const mutatorResult = yield* runMutator(integrationsServerMutators.disconnect, {
          args: { provider: "Github" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit, Effect.provide(composioStub({ unlinked })));

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
        expect(unlinked).toStrictEqual(["ca_shared_1"]);

        const remaining = yield* db.integrationConnection.findMany({
          where: { memberId: BRUNO_MEMBER_ID },
        });

        expect(remaining).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should not call Composio when the connection was never shared",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const unlinked: string[] = [];

        yield* db.integrationConnection.create({
          data: { memberId: BRUNO_MEMBER_ID, provider: "Linear" },
        });

        yield* runMutator(integrationsServerMutators.disconnect, {
          args: { provider: "Linear" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.provide(composioStub({ unlinked })));

        expect(unlinked).toStrictEqual([]);

        const remaining = yield* db.integrationConnection.findMany({
          where: { memberId: BRUNO_MEMBER_ID },
        });

        expect(remaining).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should still remove the row when the Composio unlink fails",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const unlinked: string[] = [];

        yield* db.integrationConnection.create({
          data: {
            memberId: BRUNO_MEMBER_ID,
            provider: "Github",
            composioConnectedAccountId: "ca_shared_2",
          },
        });

        const mutatorResult = yield* runMutator(integrationsServerMutators.disconnect, {
          args: { provider: "Github" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit, Effect.provide(composioStub({ unlinked, deleteFails: true })));

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));
        expect(unlinked).toStrictEqual(["ca_shared_2"]);

        const remaining = yield* db.integrationConnection.findMany({
          where: { memberId: BRUNO_MEMBER_ID },
        });

        expect(remaining).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "should refuse to disconnect another member's provider",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const unlinked: string[] = [];

        yield* db.integrationConnection.create({
          data: {
            memberId: FABIA_MEMBER_ID,
            provider: "Github",
            composioConnectedAccountId: "ca_fabia",
          },
        });

        const mutatorResult = yield* runMutator(integrationsServerMutators.disconnect, {
          args: { provider: "Github" },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit, Effect.provide(composioStub({ unlinked })));

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(unlinked).toStrictEqual([]);

        const survivors = yield* db.integrationConnection.findMany({
          where: { memberId: FABIA_MEMBER_ID },
        });

        expect(survivors).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
