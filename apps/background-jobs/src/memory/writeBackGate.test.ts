import type { ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ALL_HANDS_TEAM_ID,
  createAllDbsLayer,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Effect } from "effect";
import { writeBackLinkedTeamIds } from "#memory/writeBackGate";
import {
  linearIssueEvent as issueEvent,
  githubPullRequestEvent as pullRequestEvent,
} from "#testFixtures/connectorEvents";

const LINEAR_TEAM_ID = "linear-team-platform";
const REPOSITORY_ID = "123456789";

const testLayer = createAllDbsLayer({ seed: true });

const unlinkedEvent: ConnectorMemoryEvent = {
  ...issueEvent,
  externalRef: "linear:issue:ABC-999",
  linear: undefined,
};

interface SeedCircleLinkOptions {
  readonly commentBack: boolean;
  readonly externalId?: string;
  readonly provider?: "Github" | "Linear";
  readonly teamId: string;
}

const seedCircleLink = Effect.fn("test.seedCircleLink")(function* ({
  commentBack,
  externalId = LINEAR_TEAM_ID,
  provider = "Linear",
  teamId,
}: SeedCircleLinkOptions) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegrationCircleLink.create({
    data: {
      id: `write-back-gate-${teamId}`,
      organizationId: REINTERSECT_ORG_ID,
      provider,
      externalId,
      externalName: externalId,
      commentBack,
      teamId,
    },
  });
});

const seedWorkspaceLink = Effect.fn("test.seedWorkspaceLink")(function* (commentBack: boolean) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegrationWorkspaceLink.create({
    data: {
      id: "write-back-gate-workspace-link",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalId: LINEAR_TEAM_ID,
      externalName: LINEAR_TEAM_ID,
      commentBack,
    },
  });
});

const linkedTeams = (event: ConnectorMemoryEvent) =>
  writeBackLinkedTeamIds({ event, organizationId: REINTERSECT_ORG_ID });

describe("writeBackLinkedTeamIds", () => {
  it.effect(
    "returns the circles whose link keeps commenting back on",
    () =>
      Effect.gen(function* () {
        yield* seedCircleLink({ commentBack: true, teamId: ALL_HANDS_TEAM_ID });
        yield* seedCircleLink({ commentBack: false, teamId: FRENS_TEAM_ID });

        const teamIds = yield* linkedTeams(issueEvent);

        expect(teamIds).toStrictEqual([ALL_HANDS_TEAM_ID]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "returns nothing when every link turned commenting back off",
    () =>
      Effect.gen(function* () {
        yield* seedCircleLink({ commentBack: false, teamId: ALL_HANDS_TEAM_ID });
        yield* seedWorkspaceLink(false);

        const teamIds = yield* linkedTeams(issueEvent);

        expect(teamIds).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "adds the public circles and no private one when the workspace link comments back",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCircleLink({ commentBack: true, teamId: ALL_HANDS_TEAM_ID });
        yield* seedWorkspaceLink(true);
        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { visibility: "public" } });

        const privateTeams = yield* db.team.count({
          where: { orgId: REINTERSECT_ORG_ID, visibility: "private" },
        });
        const teamIds = yield* linkedTeams(issueEvent);

        expect(privateTeams).toBeGreaterThan(1);
        expect([...teamIds].sort()).toStrictEqual([ALL_HANDS_TEAM_ID, FRENS_TEAM_ID].sort());
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a pull request through the repository link and skips an event without a key",
    () =>
      Effect.gen(function* () {
        yield* seedCircleLink({
          commentBack: true,
          externalId: REPOSITORY_ID,
          provider: "Github",
          teamId: FRENS_TEAM_ID,
        });

        const teamIds = yield* linkedTeams(pullRequestEvent);
        const withoutKey = yield* linkedTeams(unlinkedEvent);

        expect(teamIds).toStrictEqual([FRENS_TEAM_ID]);
        expect(withoutKey).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
