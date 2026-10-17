import { describe, expect, it } from "@effect/vitest";
import { MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { connectorMemoryTargets } from "#jobs/connectorTargets";
import { linearIssueDetails, linearIssueEvent } from "#testFixtures/connectorEvents";

const EXTERNAL_TEAM_ID = "connector-targets-external";

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), MemoryRepositoryAccessAllowAll);

const linkLinearTeam = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.workspaceIntegrationCircleLink.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        provider: "Linear",
        externalId: linearIssueDetails.teamId,
        teamId,
      },
    }),
  );

const linkLinearWorkspace = Effect.flatMap(PrismaService, (db) =>
  db.workspaceIntegrationWorkspaceLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalId: linearIssueDetails.teamId,
    },
  }),
);

const createExternalCircle = Effect.flatMap(PrismaService, (db) =>
  db.team.create({
    data: {
      id: EXTERNAL_TEAM_ID,
      name: "Acme x Us",
      emoji: "🤝",
      slug: EXTERNAL_TEAM_ID,
      orgId: REINTERSECT_ORG_ID,
      external: true,
      head: { create: { createdAt: new Date() } },
    },
  }),
);

const connectFrens = Effect.flatMap(PrismaService, (db) =>
  db.teamConnection.create({
    data: {
      status: "active",
      peers: {
        create: [
          {
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: FRENS_TEAM_ID,
            organizationId: REINTERSECT_ORG_ID,
            displayName: "Reintersect",
          },
          { kind: "slack", role: "peer", status: "active", displayName: "Acme" },
        ],
      },
    },
  }),
);

const linearTargets = connectorMemoryTargets({
  event: linearIssueEvent,
  organizationId: REINTERSECT_ORG_ID,
});

describe("connectorMemoryTargets", () => {
  it.effect(
    "never targets an external circle",
    () =>
      Effect.gen(function* () {
        yield* createExternalCircle;
        yield* linkLinearTeam(ALL_HANDS_TEAM_ID);
        yield* linkLinearTeam(EXTERNAL_TEAM_ID);

        const targets = Option.getOrThrow(yield* linearTargets);

        expect(targets.targets).toStrictEqual([
          { kind: "circle", teamId: ALL_HANDS_TEAM_ID, name: expect.any(String) },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a connected circle and falls back to the workspace link",
    () =>
      Effect.gen(function* () {
        yield* connectFrens;
        yield* linkLinearTeam(FRENS_TEAM_ID);

        expect(yield* linearTargets).toStrictEqual(Option.none());

        yield* linkLinearWorkspace;

        expect(yield* linearTargets).toStrictEqual(
          Option.some({ targets: [{ kind: "workspace" }], workspaceLinked: true }),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
