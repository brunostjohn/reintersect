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
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { schema } from "@reintersect/database/zero";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { agentEnvironmentVariableQueries } from "#queries/agentEnvironmentVariables";

describe("agentEnvironmentVariableQueries", () => {
  it("excludes encrypted values and command snapshots from the sync schema", () => {
    expect("agentEnvironmentVariableSecret" in schema.tables).toBe(false);
    expect("memberAgentConversationCodingCommandEnvironment" in schema.tables).toBe(false);
  });

  it.effect("scopes personal and workspace metadata to injected identity", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const personal = yield* db.agentEnvironmentVariable.create({
        data: { key: "PERSONAL_TOKEN", memberId: BRUNO_MEMBER_ID },
      });
      const workspace = yield* db.agentEnvironmentVariable.create({
        data: { key: "WORKSPACE_TOKEN", organizationId: REINTERSECT_ORG_ID },
      });
      yield* db.agentEnvironmentVariable.create({
        data: { key: "OTHER_PERSONAL", memberId: FABIA_MEMBER_ID },
      });
      yield* db.agentEnvironmentVariable.create({
        data: { key: "OTHER_WORKSPACE", organizationId: SANDBOX_ORG_ID },
      });

      const ctx = {
        memberId: BRUNO_MEMBER_ID,
        orgId: REINTERSECT_ORG_ID,
        userId: BRUNO_USER_ID,
      };
      const personalRows = yield* runZQL(
        agentEnvironmentVariableQueries.personal.fn({ args: {}, ctx }),
      );
      const adminCtx = {
        memberId: AUSTIN_MEMBER_ID,
        orgId: REINTERSECT_ORG_ID,
        userId: AUSTIN_USER_ID,
      };
      const workspaceRows = yield* runZQL(
        agentEnvironmentVariableQueries.workspace.fn({ args: {}, ctx: adminCtx }),
      );

      expect(personalRows.map(({ id }) => id)).toEqual([personal.id]);
      expect(workspaceRows.map(({ id }) => id)).toEqual([workspace.id]);
      expect(personalRows[0]).not.toHaveProperty("encryptedValue");
      expect(workspaceRows[0]).not.toHaveProperty("secret");
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides workspace metadata from ordinary and deactivated members", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      yield* db.agentEnvironmentVariable.create({
        data: { key: "WORKSPACE_TOKEN", organizationId: REINTERSECT_ORG_ID },
      });

      const ordinaryRows = yield* runZQL(
        agentEnvironmentVariableQueries.workspace.fn({
          args: {},
          ctx: {
            memberId: FABIA_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: FABIA_USER_ID,
          },
        }),
      );

      yield* db.member.update({
        where: { id: AUSTIN_MEMBER_ID },
        data: { deactivated: true },
      });
      const deactivatedRows = yield* runZQL(
        agentEnvironmentVariableQueries.workspace.fn({
          args: {},
          ctx: {
            memberId: AUSTIN_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: AUSTIN_USER_ID,
          },
        }),
      );

      expect(ordinaryRows).toEqual([]);
      expect(deactivatedRows).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
