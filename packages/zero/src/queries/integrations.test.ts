import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { integrationQueries } from "#queries/integrations";

describe("integrations.workspaceIntegrations", () => {
  it.effect("returns only the caller's workspace rows, for any role", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const own = yield* db.workspaceIntegration.create({
        data: { organizationId: REINTERSECT_ORG_ID, provider: "Github" },
      });
      yield* db.workspaceIntegration.create({
        data: { organizationId: SANDBOX_ORG_ID, provider: "Github" },
      });

      const ownerRows = yield* runZQL(
        integrationQueries.workspaceIntegrations.fn({
          args: {},
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }),
      );
      const memberRows = yield* runZQL(
        integrationQueries.workspaceIntegrations.fn({
          args: {},
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }),
      );

      expect(ownerRows.map(({ id }) => id)).toStrictEqual([own.id]);
      expect(memberRows.map(({ id }) => id)).toStrictEqual([own.id]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
