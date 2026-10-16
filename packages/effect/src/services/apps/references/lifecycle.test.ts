import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, TestClock } from "effect";
import { enqueueIntegrationReferenceEvents } from "./lifecycle";

const ORG = "org_1";

const DEPLOY_REF = "integration:app_deploys:deployment:dpl_1";

const STATUS_REF = "integration:app_status:incident:42";

const UNREVISED_REF = "integration:app_deploys:deployment:dpl_2";

interface CreatedDelivery {
  readonly installId: string;
  readonly type: string;
  readonly payload: unknown;
}

interface FakeCircle {
  readonly visibility: "public" | "private";
  readonly external: boolean;
}

interface FakeInstall {
  readonly id: string;
  readonly appId: string;
  readonly kind: "Workspace" | "DevMember";
  readonly memberId: string | null;
  readonly scopes: ReadonlyArray<string>;
  readonly version: { readonly manifest: unknown };
}

interface FakeWorld {
  readonly circle?: FakeCircle | null;
  readonly installs?: ReadonlyArray<FakeInstall>;
  readonly invitedInstallIds?: ReadonlyArray<string>;
  readonly circleMemberIds?: ReadonlyArray<string>;
}

const REFERENCE_EVENTS = { manifest: { events: ["reference.created", "reference.removed"] } };

const DEPLOYS_INSTALL: FakeInstall = {
  id: "install_deploys",
  appId: "app_deploys",
  kind: "Workspace",
  memberId: null,
  scopes: ["conversations:read"],
  version: REFERENCE_EVENTS,
};

const STATUS_INSTALL: FakeInstall = {
  id: "install_status",
  appId: "app_status",
  kind: "Workspace",
  memberId: null,
  scopes: ["conversations:read"],
  version: { manifest: { events: ["decision.published"] } },
};

const PUBLIC_CIRCLE: FakeCircle = { visibility: "public", external: false };

const PRIVATE_CIRCLE: FakeCircle = { visibility: "private", external: false };

interface InIdsWhere {
  readonly where: { readonly memberId?: { readonly in: ReadonlyArray<string> } };
}

const run = (
  options: Parameters<typeof enqueueIntegrationReferenceEvents>[0],
  {
    circle = PUBLIC_CIRCLE,
    installs = [DEPLOYS_INSTALL, STATUS_INSTALL],
    invitedInstallIds = [],
    circleMemberIds = [],
  }: FakeWorld = {},
) => {
  const created: Array<CreatedDelivery> = [];
  const prisma = Layer.succeed(PrismaService, {
    teamMessageBoardPost: {
      findFirst: () =>
        Effect.succeed(circle === null ? null : { team: { id: "circle_1", ...circle } }),
    },
    team: {
      findFirst: ({ where }: { readonly where: { readonly id: string } }) =>
        Effect.succeed(circle === null ? null : { id: where.id, ...circle }),
    },
    teamMember: {
      findMany: ({ where }: InIdsWhere) =>
        Effect.succeed(
          Array.map(
            Array.filter(circleMemberIds, (memberId) =>
              Array.contains(where.memberId?.in ?? [], memberId),
            ),
            (memberId) => ({ memberId }),
          ),
        ),
    },
    appEventSubscription: {
      findMany: () => Effect.succeed(Array.map(invitedInstallIds, (installId) => ({ installId }))),
    },
    appInstall: {
      findMany: () => Effect.succeed(installs),
      findUnique: ({ where }: { readonly where: { readonly id: string } }) =>
        Effect.succeed({ appId: where.id.replace("install_", "app_"), versionId: "version_1" }),
    },
    connectorResource: {
      findMany: () =>
        Effect.succeed([
          {
            externalRef: DEPLOY_REF,
            url: "https://deploys.example.com/acme/web/dpl_1",
            details: { _tag: "integration", version: 3, access: "granted", revision: 12 },
          },
          {
            externalRef: STATUS_REF,
            url: "https://status.example.com/incidents/42",
            details: { _tag: "integration" },
          },
          {
            externalRef: UNREVISED_REF,
            url: "https://deploys.example.com/acme/web/dpl_2",
            details: { _tag: "integration", version: 3, access: "granted" },
          },
        ]),
    },
    appDelivery: {
      create: ({ data }: { readonly data: CreatedDelivery }) =>
        Effect.sync(() => {
          created.push(data);

          return { id: `delivery_${created.length}` };
        }),
    },
  } as never);

  return Effect.gen(function* () {
    yield* TestClock.setTime(Date.parse("2026-10-04T12:00:00.000Z"));

    const count = yield* enqueueIntegrationReferenceEvents(options);

    return { count, created };
  }).pipe(Effect.provide(prisma));
};

const DEPLOY_CREATED = {
  organizationId: ORG,
  conversationId: "post_1",
  created: [{ externalRef: DEPLOY_REF, replyId: null }],
  removed: [],
};

const recipients = (created: ReadonlyArray<CreatedDelivery>) =>
  Array.map(created, ({ installId }) => installId);

describe("enqueueIntegrationReferenceEvents", () => {
  it.effect("enqueues reference events with the stored revision for apps that subscribed", () =>
    Effect.gen(function* () {
      const { count, created } = yield* run({
        organizationId: ORG,
        conversationId: "post_1",
        created: [
          { externalRef: DEPLOY_REF, replyId: null },
          { externalRef: STATUS_REF, replyId: null },
          { externalRef: "github:pr:acme/web#1", replyId: null },
        ],
        removed: [{ externalRef: DEPLOY_REF, replyId: "reply_1" }],
      });

      expect(count).toBe(2);
      expect(
        Array.map(created, ({ installId, payload, type }) => ({ installId, payload, type })),
      ).toStrictEqual([
        {
          installId: "install_deploys",
          type: "reference.created",
          payload: {
            reference: {
              kind: "deployment",
              externalId: "dpl_1",
              url: "https://deploys.example.com/acme/web/dpl_1",
              version: 12,
              circleId: "circle_1",
              conversationId: "post_1",
              replyId: null,
            },
          },
        },
        {
          installId: "install_deploys",
          type: "reference.removed",
          payload: {
            reference: {
              kind: "deployment",
              externalId: "dpl_1",
              url: "https://deploys.example.com/acme/web/dpl_1",
              version: 12,
              circleId: "circle_1",
              conversationId: "post_1",
              replyId: "reply_1",
            },
          },
        },
      ]);
    }),
  );

  it.effect("reports revision 0 for an object the app has never versioned", () =>
    Effect.gen(function* () {
      const { created } = yield* run({
        organizationId: ORG,
        conversationId: "post_1",
        created: [{ externalRef: UNREVISED_REF, replyId: null }],
        removed: [],
      });

      expect(Array.map(created, ({ payload }) => payload)).toStrictEqual([
        {
          reference: {
            kind: "deployment",
            externalId: "dpl_2",
            url: "https://deploys.example.com/acme/web/dpl_2",
            version: 0,
            circleId: "circle_1",
            conversationId: "post_1",
            replyId: null,
          },
        },
      ]);
    }),
  );

  it.effect("locates a reference in an unfiled chat message by its circle", () =>
    Effect.gen(function* () {
      const { created } = yield* run({
        organizationId: ORG,
        conversationId: null,
        circleId: "circle_chat",
        created: [{ externalRef: DEPLOY_REF, replyId: "message_1" }],
        removed: [],
      });

      expect(Array.map(created, ({ payload }) => payload)).toStrictEqual([
        {
          reference: {
            kind: "deployment",
            externalId: "dpl_1",
            url: "https://deploys.example.com/acme/web/dpl_1",
            version: 12,
            circleId: "circle_chat",
            conversationId: null,
            replyId: "message_1",
          },
        },
      ]);
    }),
  );

  it.effect("does nothing when no occurrence names an app reference", () =>
    Effect.gen(function* () {
      const { count, created } = yield* run({
        organizationId: ORG,
        conversationId: "post_1",
        created: [{ externalRef: "web:https://example.com/a", replyId: null }],
        removed: [],
      });

      expect(count).toBe(0);
      expect(created).toStrictEqual([]);
    }),
  );

  it.effect("tells a workspace app about a private circle only once it was invited there", () =>
    Effect.gen(function* () {
      const uninvited = yield* run(DEPLOY_CREATED, { circle: PRIVATE_CIRCLE });
      const invited = yield* run(DEPLOY_CREATED, {
        circle: PRIVATE_CIRCLE,
        invitedInstallIds: [DEPLOYS_INSTALL.id],
      });

      expect(recipients(uninvited.created)).toStrictEqual([]);
      expect(recipients(invited.created)).toStrictEqual([DEPLOYS_INSTALL.id]);
    }),
  );

  it.effect("never tells an app about references in a Connect circle", () =>
    Effect.gen(function* () {
      const { count, created } = yield* run(DEPLOY_CREATED, {
        circle: { visibility: "public", external: true },
        invitedInstallIds: [DEPLOYS_INSTALL.id],
      });

      expect(count).toBe(0);
      expect(created).toStrictEqual([]);
    }),
  );

  it.effect("needs conversations:read to hear about references", () =>
    Effect.gen(function* () {
      const { created } = yield* run(DEPLOY_CREATED, {
        installs: [{ ...DEPLOYS_INSTALL, scopes: ["references:write"] }],
      });

      expect(created).toStrictEqual([]);
    }),
  );

  it.effect("tells a dev install only about its developer's circles", () =>
    Effect.gen(function* () {
      const devInstall: FakeInstall = {
        ...DEPLOYS_INSTALL,
        id: "install_deploys_dev",
        kind: "DevMember",
        memberId: "member_dev",
      };

      const outside = yield* run(DEPLOY_CREATED, { installs: [devInstall] });
      const inside = yield* run(DEPLOY_CREATED, {
        circle: PRIVATE_CIRCLE,
        installs: [devInstall],
        circleMemberIds: ["member_dev"],
      });

      expect(recipients(outside.created)).toStrictEqual([]);
      expect(recipients(inside.created)).toStrictEqual([devInstall.id]);
    }),
  );

  it.effect("sends nothing when the conversation is gone", () =>
    Effect.gen(function* () {
      const { count } = yield* run(DEPLOY_CREATED, { circle: null });

      expect(count).toBe(0);
    }),
  );
});
