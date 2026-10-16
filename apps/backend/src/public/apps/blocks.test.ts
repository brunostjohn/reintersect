import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppInstallPrincipalSchema } from "@reintersect/api/apps";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect, Ref, Schema } from "effect";
import {
  BlocksTestLayer,
  blocksManifest,
  FakeApp,
  goNoGoRender,
  placedBlock,
} from "#apps/blocks/testFixtures";
import { getAppBlock, revalidateAppBlock } from "./blocks";

const installPrincipal = ({ installId, appId }: { installId: string; appId: string }) =>
  Schema.decodeUnknownSync(ReintersectAppInstallPrincipalSchema)({
    kind: "install",
    installId,
    appId,
    workspaceId: REINTERSECT_ORG_ID,
    scopes: blocksManifest().scopes,
  });

describe("app block reads and revalidation", () => {
  it.effect(
    "returns the block row's timestamps",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const placed = yield* placedBlock;
        const read = yield* getAppBlock({
          principal: installPrincipal(placed),
          blockId: placed.blockId,
        });
        const row = yield* db.integrationBlock.findUniqueOrThrow({
          where: { id: placed.blockId },
          select: { createdAt: true, updatedAt: true },
        });

        expect(read).toMatchObject({ id: placed.blockId, ...row });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reports a revalidation that lost a race as a version conflict",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const fake = yield* FakeApp;

        const placed = yield* placedBlock;

        yield* Ref.set(fake.render, () =>
          db.integrationBlock
            .update({ where: { id: placed.blockId }, data: { revision: { increment: 1 } } })
            .pipe(Effect.as(goNoGoRender("rendered"))),
        );

        const conflict = yield* revalidateAppBlock({
          principal: installPrincipal(placed),
          blockId: placed.blockId,
        }).pipe(Effect.flip);

        expect(conflict).toMatchObject({
          _tag: "ReintersectAppBlockVersionConflictError",
          blockId: placed.blockId,
          expectedVersion: 0,
          currentVersion: 1,
        });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reports stored state that no longer fits the schema as invalid state",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const placed = yield* placedBlock;

        yield* db.integrationBlockData.update({
          where: { blockId: placed.blockId },
          data: { state: { status: 42 } },
        });

        const invalid = yield* revalidateAppBlock({
          principal: installPrincipal(placed),
          blockId: placed.blockId,
        }).pipe(Effect.flip);

        expect(invalid).toMatchObject({
          _tag: "ReintersectAppBlockStateInvalidError",
          blockId: placed.blockId,
          issues: [expect.objectContaining({ path: expect.arrayContaining(["state", "status"]) })],
        });
      }).pipe(Effect.provide(BlocksTestLayer)),
    { timeout: 60_000 },
  );
});
