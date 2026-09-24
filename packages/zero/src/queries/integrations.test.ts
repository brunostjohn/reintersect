import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { BRUNO_CTX, createAllDbsLayer, FABIA_CTX, runZQL } from "#__test__/index";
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
          ctx: BRUNO_CTX,
        }),
      );
      const memberRows = yield* runZQL(
        integrationQueries.workspaceIntegrations.fn({
          args: {},
          ctx: FABIA_CTX,
        }),
      );

      expect(ownerRows.map(({ id }) => id)).toStrictEqual([own.id]);
      expect(memberRows.map(({ id }) => id)).toStrictEqual([own.id]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("carries the member who connected the provider and their user", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.workspaceIntegration.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear",
          installedByMemberId: BRUNO_MEMBER_ID,
        },
      });
      yield* db.workspaceIntegration.create({
        data: { organizationId: REINTERSECT_ORG_ID, provider: "Github" },
      });

      const rows = yield* runZQL(
        integrationQueries.workspaceIntegrations.fn({
          args: {},
          ctx: FABIA_CTX,
        }),
      );
      const byProvider = new Map(rows.map((row) => [row.provider, row]));

      expect(byProvider.get("Linear")?.installedByMember?.user?.id).toBe(BRUNO_USER_ID);
      expect(byProvider.get("Github")?.installedByMember).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("integrations.circleLinks and integrations.providerCircleLinks", () => {
  it.effect("scope circle links by circle and by provider, with the circle they belong to", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const linear = yield* db.workspaceIntegrationCircleLink.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear",
          externalId: "linear-team-1",
          teamId: ALL_HANDS_TEAM_ID,
        },
      });
      yield* db.workspaceIntegrationCircleLink.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Github",
          externalId: "42",
          teamId: BRUNO_TEAM_ID,
        },
      });

      const circleRows = yield* runZQL(
        integrationQueries.circleLinks.fn({ args: { teamId: ALL_HANDS_TEAM_ID }, ctx: BRUNO_CTX }),
      );
      const providerRows = yield* runZQL(
        integrationQueries.providerCircleLinks.fn({ args: { provider: "Linear" }, ctx: BRUNO_CTX }),
      );

      expect(circleRows.map(({ id }) => id)).toStrictEqual([linear.id]);
      expect(providerRows.map(({ id }) => id)).toStrictEqual([linear.id]);
      expect(providerRows[0]?.team).toMatchObject({ id: ALL_HANDS_TEAM_ID });
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("integrations.workspaceLinks", () => {
  it.effect("returns only the workspace links of the caller's organization", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const own = yield* db.workspaceIntegrationWorkspaceLink.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear",
          externalId: "linear-team-1",
        },
      });
      yield* db.workspaceIntegrationWorkspaceLink.create({
        data: {
          organizationId: SANDBOX_ORG_ID,
          provider: "Linear",
          externalId: "linear-team-2",
        },
      });

      const rows = yield* runZQL(
        integrationQueries.workspaceLinks.fn({ args: {}, ctx: FABIA_CTX }),
      );

      expect(rows.map(({ id }) => id)).toStrictEqual([own.id]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("integrations.connectorImports and integrations.workspaceConnectorImports", () => {
  it.effect("serve the circle's imports and the workspace-wide imports, newest first", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const olderCircle = yield* db.connectorImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear",
          externalId: "linear-team-1",
          teamId: ALL_HANDS_TEAM_ID,
          sinceAt: new Date("2026-06-01T00:00:00.000Z"),
          runId: "run-older",
          createdAt: new Date("2026-09-01T00:00:00.000Z"),
        },
      });
      const newerCircle = yield* db.connectorImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear",
          externalId: "linear-team-1",
          teamId: ALL_HANDS_TEAM_ID,
          sinceAt: new Date("2026-06-02T00:00:00.000Z"),
          runId: "run-newer",
          createdAt: new Date("2026-09-02T00:00:00.000Z"),
        },
      });
      yield* db.connectorImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Linear",
          externalId: "linear-team-2",
          teamId: BRUNO_TEAM_ID,
          sinceAt: new Date("2026-06-03T00:00:00.000Z"),
          runId: "run-other-circle",
        },
      });
      const olderWorkspace = yield* db.connectorImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Github",
          externalId: "42",
          sinceAt: new Date("2026-06-01T00:00:00.000Z"),
          runId: "run-workspace-older",
          createdAt: new Date("2026-09-01T00:00:00.000Z"),
        },
      });
      const newerWorkspace = yield* db.connectorImport.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          provider: "Github",
          externalId: "43",
          sinceAt: new Date("2026-06-02T00:00:00.000Z"),
          runId: "run-workspace-newer",
          createdAt: new Date("2026-09-02T00:00:00.000Z"),
        },
      });
      yield* db.connectorImport.create({
        data: {
          organizationId: SANDBOX_ORG_ID,
          provider: "Github",
          externalId: "45",
          sinceAt: new Date("2026-06-04T00:00:00.000Z"),
          runId: "run-other-workspace",
        },
      });

      const circleRows = yield* runZQL(
        integrationQueries.connectorImports.fn({
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: BRUNO_CTX,
        }),
      );
      const workspaceRows = yield* runZQL(
        integrationQueries.workspaceConnectorImports.fn({ args: {}, ctx: FABIA_CTX }),
      );

      expect(circleRows.map(({ id }) => id)).toStrictEqual([newerCircle.id, olderCircle.id]);
      expect(workspaceRows.map(({ id }) => id)).toStrictEqual([
        newerWorkspace.id,
        olderWorkspace.id,
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
