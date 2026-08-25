import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { workspaceIntegrationsClientMutators } from "#mutations/index";

const OWNER_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const ADMIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const MEMBER_CTX = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

describe("[zero.client] workspaceIntegrations.disconnect", () => {
  it.effect(
    "should let an owner delete the workspace integration",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegration.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "Github" },
        });

        const mutatorResult = yield* runMutator(workspaceIntegrationsClientMutators.disconnect, {
          args: { provider: "Github" },
          ctx: OWNER_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const remaining = yield* db.workspaceIntegration.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(remaining).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should let an admin delete the workspace integration",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegration.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "Linear" },
        });

        const mutatorResult = yield* runMutator(workspaceIntegrationsClientMutators.disconnect, {
          args: { provider: "Linear" },
          ctx: ADMIN_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const remaining = yield* db.workspaceIntegration.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(remaining).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should refuse a plain member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegration.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "Github" },
        });

        const mutatorResult = yield* runMutator(workspaceIntegrationsClientMutators.disconnect, {
          args: { provider: "Github" },
          ctx: MEMBER_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const survivors = yield* db.workspaceIntegration.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(survivors).toHaveLength(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail when the provider is not connected for the workspace",
    Effect.fn(
      function* () {
        const mutatorResult = yield* runMutator(workspaceIntegrationsClientMutators.disconnect, {
          args: { provider: "Linear" },
          ctx: OWNER_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
