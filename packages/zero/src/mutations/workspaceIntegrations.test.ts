import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX as ADMIN_CTX,
  createAllDbsLayer,
  FABIA_CTX as MEMBER_CTX,
  BRUNO_CTX as OWNER_CTX,
  runMutator,
} from "#__test__/index";
import { workspaceIntegrationsClientMutators } from "#mutations/index";

const LINK_ID = "vuqzn1xt2ubqrnbgcxxo1zjc";

const SECOND_LINK_ID = "k3f7t2wq9xzr5m8n1cvb6hjd";

const OTHER_LINK_ID = "yqp8s2lxk6cz2n7hr3vd4wmt";

const IGNORED_LINK_ID = "m5q7x3vt8bcz2nrk9wdh4pfs";

const WORKSPACE_LINK_ID = "w7hq2ntz5xcb3rm9ksvd8fpj";

const OTHER_WORKSPACE_LINK_ID = "q4mz8vhn2xcb5rt7ksdw9fpl";

const EXTERNAL_ID = "linear-team-1";

interface CircleLinkOptions {
  readonly id: string;
  readonly teamId: string;
  readonly externalId?: string;
  readonly historyDays?: 30 | 90 | 365 | null;
}

interface WorkspaceLinkOptions {
  readonly id: string;
  readonly externalId?: string;
  readonly historyDays?: 30 | 90 | 365 | null;
}

const circleLinkArgs = ({
  id,
  teamId,
  externalId = EXTERNAL_ID,
  historyDays = null,
}: CircleLinkOptions) => ({
  id,
  provider: "Linear" as const,
  teamId,
  externalId,
  externalName: "Platform",
  historyDays,
});

const workspaceLinkArgs = ({
  id,
  externalId = EXTERNAL_ID,
  historyDays = null,
}: WorkspaceLinkOptions) => ({
  id,
  provider: "Linear" as const,
  externalId,
  externalName: "Platform",
  historyDays,
});

const circleLinkRow = ({ id, teamId, externalId = EXTERNAL_ID }: CircleLinkOptions) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  provider: "Linear" as const,
  externalId,
  teamId,
});

const workspaceLinkRow = ({ id, externalId = EXTERNAL_ID }: WorkspaceLinkOptions) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  provider: "Linear" as const,
  externalId,
});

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

describe("[zero.client] workspaceIntegrations.linkCircle", () => {
  it.effect(
    "should link a team per circle once, keep the circle's other teams, and store the window",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(workspaceIntegrationsClientMutators.linkCircle, {
          args: circleLinkArgs({ id: LINK_ID, teamId: ALL_HANDS_TEAM_ID, historyDays: 90 }),
          ctx: OWNER_CTX,
        });
        yield* runMutator(workspaceIntegrationsClientMutators.linkCircle, {
          args: circleLinkArgs({
            id: SECOND_LINK_ID,
            teamId: ALL_HANDS_TEAM_ID,
            externalId: "linear-team-2",
          }),
          ctx: ADMIN_CTX,
        });
        yield* runMutator(workspaceIntegrationsClientMutators.linkCircle, {
          args: circleLinkArgs({ id: OTHER_LINK_ID, teamId: BRUNO_TEAM_ID }),
          ctx: ADMIN_CTX,
        });

        const duplicate = yield* runMutator(workspaceIntegrationsClientMutators.linkCircle, {
          args: circleLinkArgs({ id: IGNORED_LINK_ID, teamId: ALL_HANDS_TEAM_ID }),
          ctx: ADMIN_CTX,
        }).pipe(Effect.exit);

        const links = yield* db.workspaceIntegrationCircleLink.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
          orderBy: { id: "asc" },
        });

        expect(duplicate).toStrictEqual(Exit.succeed(undefined));
        expect(links.map(({ id }) => id)).toStrictEqual(
          [LINK_ID, SECOND_LINK_ID, OTHER_LINK_ID].sort(),
        );
        expect(links.find(({ id }) => id === LINK_ID)).toMatchObject({
          teamId: ALL_HANDS_TEAM_ID,
          externalId: EXTERNAL_ID,
          externalName: "Platform",
          historyDays: 90,
          commentBack: true,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should refuse a plain member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(workspaceIntegrationsClientMutators.linkCircle, {
          args: circleLinkArgs({ id: LINK_ID, teamId: ALL_HANDS_TEAM_ID }),
          ctx: MEMBER_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const links = yield* db.workspaceIntegrationCircleLink.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(links).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] workspaceIntegrations.unlinkCircle", () => {
  it.effect(
    "should remove only the named link and leave the circle's other teams alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegrationCircleLink.createMany({
          data: [
            circleLinkRow({ id: LINK_ID, teamId: ALL_HANDS_TEAM_ID }),
            circleLinkRow({
              id: SECOND_LINK_ID,
              teamId: ALL_HANDS_TEAM_ID,
              externalId: "linear-team-2",
            }),
            circleLinkRow({ id: OTHER_LINK_ID, teamId: BRUNO_TEAM_ID }),
          ],
        });

        yield* runMutator(workspaceIntegrationsClientMutators.unlinkCircle, {
          args: { provider: "Linear", teamId: ALL_HANDS_TEAM_ID, externalId: EXTERNAL_ID },
          ctx: OWNER_CTX,
        });

        const links = yield* db.workspaceIntegrationCircleLink.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
          orderBy: { id: "asc" },
        });

        expect(links.map(({ id }) => id)).toStrictEqual([SECOND_LINK_ID, OTHER_LINK_ID]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] workspaceIntegrations.linkWorkspace", () => {
  it.effect(
    "should link the Linear team once for the whole workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* runMutator(workspaceIntegrationsClientMutators.linkWorkspace, {
          args: workspaceLinkArgs({ id: WORKSPACE_LINK_ID, historyDays: 90 }),
          ctx: ADMIN_CTX,
        });
        yield* runMutator(workspaceIntegrationsClientMutators.linkWorkspace, {
          args: workspaceLinkArgs({ id: OTHER_WORKSPACE_LINK_ID }),
          ctx: ADMIN_CTX,
        });

        const links = yield* db.workspaceIntegrationWorkspaceLink.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(links.map(({ id }) => id)).toStrictEqual([WORKSPACE_LINK_ID]);
        expect(links[0]).toMatchObject({
          externalId: EXTERNAL_ID,
          externalName: "Platform",
          commentBack: true,
          historyDays: 90,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should refuse a plain member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const mutatorResult = yield* runMutator(workspaceIntegrationsClientMutators.linkWorkspace, {
          args: workspaceLinkArgs({ id: WORKSPACE_LINK_ID }),
          ctx: MEMBER_CTX,
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const links = yield* db.workspaceIntegrationWorkspaceLink.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(links).toHaveLength(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] workspaceIntegrations.unlinkWorkspace", () => {
  it.effect(
    "should remove only the named workspace link",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegrationWorkspaceLink.createMany({
          data: [
            workspaceLinkRow({ id: WORKSPACE_LINK_ID }),
            workspaceLinkRow({ id: OTHER_WORKSPACE_LINK_ID, externalId: "linear-team-2" }),
          ],
        });

        yield* runMutator(workspaceIntegrationsClientMutators.unlinkWorkspace, {
          args: { provider: "Linear", externalId: EXTERNAL_ID },
          ctx: OWNER_CTX,
        });

        const links = yield* db.workspaceIntegrationWorkspaceLink.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(links.map(({ id }) => id)).toStrictEqual([OTHER_WORKSPACE_LINK_ID]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] workspaceIntegrations.setCommentBack", () => {
  it.effect(
    "should turn the comment back off for a circle link and for a workspace link, and fail without one",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegrationCircleLink.create({
          data: circleLinkRow({ id: LINK_ID, teamId: ALL_HANDS_TEAM_ID }),
        });
        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: workspaceLinkRow({ id: WORKSPACE_LINK_ID }),
        });

        yield* runMutator(workspaceIntegrationsClientMutators.setCommentBack, {
          args: {
            provider: "Linear",
            externalId: EXTERNAL_ID,
            teamId: ALL_HANDS_TEAM_ID,
            commentBack: false,
          },
          ctx: ADMIN_CTX,
        });
        yield* runMutator(workspaceIntegrationsClientMutators.setCommentBack, {
          args: { provider: "Linear", externalId: EXTERNAL_ID, teamId: null, commentBack: false },
          ctx: OWNER_CTX,
        });
        const unlinked = yield* runMutator(workspaceIntegrationsClientMutators.setCommentBack, {
          args: {
            provider: "Linear",
            externalId: "linear-team-2",
            teamId: null,
            commentBack: false,
          },
          ctx: OWNER_CTX,
        }).pipe(Effect.exit);

        expect(
          yield* db.workspaceIntegrationCircleLink.findUnique({ where: { id: LINK_ID } }),
        ).toMatchObject({ commentBack: false });
        expect(
          yield* db.workspaceIntegrationWorkspaceLink.findUnique({
            where: { id: WORKSPACE_LINK_ID },
          }),
        ).toMatchObject({ commentBack: false });
        expect(unlinked).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should refuse a plain member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: workspaceLinkRow({ id: WORKSPACE_LINK_ID }),
        });

        const mutatorResult = yield* runMutator(
          workspaceIntegrationsClientMutators.setCommentBack,
          {
            args: { provider: "Linear", externalId: EXTERNAL_ID, teamId: null, commentBack: false },
            ctx: MEMBER_CTX,
          },
        ).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));

        const link = yield* db.workspaceIntegrationWorkspaceLink.findUnique({
          where: { id: WORKSPACE_LINK_ID },
        });

        expect(link).toMatchObject({ commentBack: true });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] workspaceIntegrations.setHistoryDays", () => {
  it.effect(
    "should widen every workspace link of that provider",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: { ...workspaceLinkRow({ id: WORKSPACE_LINK_ID }), historyDays: 30 },
        });
        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: {
            ...workspaceLinkRow({ id: OTHER_WORKSPACE_LINK_ID, externalId: "linear-team-2" }),
            historyDays: 30,
          },
        });

        yield* runMutator(workspaceIntegrationsClientMutators.setHistoryDays, {
          args: { provider: "Linear", externalId: null, teamId: null, historyDays: 365 },
          ctx: OWNER_CTX,
        });

        expect(
          yield* db.workspaceIntegrationWorkspaceLink.findMany({
            where: { organizationId: REINTERSECT_ORG_ID, provider: "Linear" },
            orderBy: { externalId: "asc" },
            select: { externalId: true, historyDays: true },
          }),
        ).toStrictEqual([
          { externalId: EXTERNAL_ID, historyDays: 365 },
          { externalId: "linear-team-2", historyDays: 365 },
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should narrow one circle link without touching the workspace link",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegrationCircleLink.create({
          data: { ...circleLinkRow({ id: LINK_ID, teamId: ALL_HANDS_TEAM_ID }), historyDays: 365 },
        });
        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: { ...workspaceLinkRow({ id: WORKSPACE_LINK_ID }), historyDays: 365 },
        });

        yield* runMutator(workspaceIntegrationsClientMutators.setHistoryDays, {
          args: {
            provider: "Linear",
            externalId: EXTERNAL_ID,
            teamId: ALL_HANDS_TEAM_ID,
            historyDays: 30,
          },
          ctx: ADMIN_CTX,
        });

        expect(
          yield* db.workspaceIntegrationCircleLink.findUnique({ where: { id: LINK_ID } }),
        ).toMatchObject({ historyDays: 30 });
        expect(
          yield* db.workspaceIntegrationWorkspaceLink.findUnique({
            where: { id: WORKSPACE_LINK_ID },
          }),
        ).toMatchObject({ historyDays: 365 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should refuse a plain member and leave the window alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: { ...workspaceLinkRow({ id: WORKSPACE_LINK_ID }), historyDays: 30 },
        });

        const mutatorResult = yield* runMutator(
          workspaceIntegrationsClientMutators.setHistoryDays,
          {
            args: { provider: "Linear", externalId: null, teamId: null, historyDays: 365 },
            ctx: MEMBER_CTX,
          },
        ).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(
          yield* db.workspaceIntegrationWorkspaceLink.findUnique({
            where: { id: WORKSPACE_LINK_ID },
          }),
        ).toMatchObject({ historyDays: 30 });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
