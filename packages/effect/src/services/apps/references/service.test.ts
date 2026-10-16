import type { ReferenceInstall } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Exit, Layer } from "effect";
import {
  ExternalReferenceInvalidTarget,
  ExternalReferenceUnavailable,
} from "#schema/externalReferences/index";
import { AppDeliveryTimeoutError } from "#services/apps/delivery/errors";
import { AppInteractiveDeliveries } from "#services/apps/delivery/interactive";
import { IntegrationReferenceBlocks } from "./blocks";
import {
  IntegrationReferenceAppNotInstalledError,
  IntegrationReferenceKindNotSearchableError,
  IntegrationReferenceSearchUnavailableError,
} from "./errors";
import { AppReferences } from "./service";

const ORG = "org_1";

const DEPLOY_APP = "app_deploys";

const STATUS_APP = "app_status";

const TREE = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Production deploy" },
  content: [{ type: "uiText" }],
} as const;

interface InstallRowOptions {
  readonly id: string;
  readonly appId: string;
  readonly patterns: ReadonlyArray<readonly [string, string]>;
  readonly kind?: string;
  readonly searchable?: boolean;
}

const installRow = ({
  id,
  appId,
  patterns,
  kind = "deployment",
  searchable = true,
}: InstallRowOptions) => ({
  id,
  appId,
  kind: "Workspace" as ReferenceInstall["kind"],
  organizationId: ORG,
  app: { organizationId: ORG, distribution: "Private", domains: [] },
  version: {
    manifest: {
      references: [
        {
          kind,
          title: "Deployment",
          searchable,
          hasBlock: true,
          patterns: Array.map(patterns, ([patternId, pattern]) => ({ id: patternId, pattern })),
        },
      ],
    },
  },
});

const ROWS = [
  installRow({
    id: "install_deploys",
    appId: DEPLOY_APP,
    patterns: [["deployment", "https://deploys.example.com/:team/:project/:id"]],
  }),
  installRow({
    id: "install_status",
    appId: STATUS_APP,
    kind: "incident",
    searchable: false,
    patterns: [["incident", "https://status.example.com/incidents/:id"]],
  }),
];

interface ResolveCall {
  readonly installId: string;
  readonly actorMemberId?: string;
  readonly data: {
    readonly items: ReadonlyArray<{
      readonly url: string;
      readonly patternId: string;
      readonly params: unknown;
    }>;
  };
}

interface Scenario {
  readonly resolve?: (
    call: ResolveCall,
  ) => Effect.Effect<ReadonlyArray<unknown>, AppDeliveryTimeoutError>;
  readonly search?: () => Effect.Effect<ReadonlyArray<unknown>, AppDeliveryTimeoutError>;
}

const unexpected = () => Effect.die("unexpected delivery");

const run = <A, E>(scenario: Scenario, use: (references: AppReferences) => Effect.Effect<A, E>) => {
  const calls: Array<ResolveCall> = [];
  const writes: Array<string> = [];
  const write = (operation: string) => () =>
    Effect.sync(() => {
      writes.push(operation);
    });
  const prisma = Layer.succeed(PrismaService, {
    appInstall: {
      findMany: ({ where }: { readonly where: { readonly appId?: string } }) =>
        Effect.succeed(
          Array.filter(ROWS, (row) => where.appId === undefined || row.appId === where.appId),
        ),
    },
    connectorResource: {
      create: write("connectorResource.create"),
      update: write("connectorResource.update"),
      upsert: write("connectorResource.upsert"),
    },
    connectorResourceMemberAccess: {
      upsert: write("connectorResourceMemberAccess.upsert"),
      deleteMany: write("connectorResourceMemberAccess.deleteMany"),
    },
  } as never);
  const deliveries = Layer.succeed(AppInteractiveDeliveries, {
    referenceResolve: (call: ResolveCall) => {
      calls.push(call);

      return Effect.map((scenario.resolve ?? unexpected)(call), (items) => ({
        _tag: "Completed",
        deliveryId: "delivery_1",
        result: { items },
      }));
    },
    referenceSearch: () =>
      Effect.map((scenario.search ?? unexpected)(), (items) => ({
        _tag: "Completed",
        deliveryId: "delivery_2",
        result: { items },
      })),
  } as never);
  const blocks = Layer.succeed(IntegrationReferenceBlocks, {
    project: (tree) =>
      Effect.succeed({ block: tree as never, text: "Production deploy", actionRefs: [] }),
  });

  return Effect.flatMap(AppReferences, use).pipe(
    Effect.map((value) => ({ value, calls, writes })),
    Effect.provide(
      AppReferences.DefaultWithoutDependencies.pipe(
        Layer.provide(Layer.mergeAll(prisma, deliveries, blocks)),
      ),
    ),
  );
};

const granted = (url: string, externalId: string) => ({
  url,
  access: "granted",
  visibility: "public",
  externalId,
  title: `Deploy ${externalId}`,
  summary: "Ready in production",
  status: { state: "success", label: "Ready" },
  updatedAt: new Date("2026-10-04T10:00:00.000Z"),
  block: { tree: TREE, actions: {} },
});

const DEPLOY_URL = "https://deploys.example.com/acme/web/dpl_1";

describe("AppReferences.resolveUrls", () => {
  it.effect("matches, batches per install and maps every answer back to its URL", () =>
    Effect.gen(function* () {
      const { value, calls } = yield* run(
        {
          resolve: ({ installId, data }) =>
            installId === "install_status"
              ? Effect.fail(new AppDeliveryTimeoutError({ deliveryClass: "interactive" }))
              : Effect.succeed([
                  granted(`${DEPLOY_URL}`, "dpl_1"),
                  { url: data.items[1]?.url ?? "", access: "forbidden" },
                ]),
        },
        (references) =>
          references.resolveUrls({
            organizationId: ORG,
            memberId: "member_1",
            urls: [
              `${DEPLOY_URL}?tab=logs`,
              "https://deploys.example.com/acme/web/dpl_2",
              "https://status.example.com/incidents/42",
              "https://elsewhere.example.com/x",
              `${DEPLOY_URL}?tab=logs`,
            ],
          }),
      );

      expect(Array.map(value, ({ _tag }) => _tag)).toStrictEqual([
        "Resolved",
        "Withheld",
        "Failed",
        "Unmatched",
      ]);
      expect(value[0]).toMatchObject({
        _tag: "Resolved",
        url: `${DEPLOY_URL}?tab=logs`,
        reference: {
          installKind: "Workspace",
          hasBlock: true,
          target: {
            provider: "integration",
            appId: DEPLOY_APP,
            kind: "deployment",
            externalId: "dpl_1",
            identifier: `${DEPLOY_APP}:deployment:dpl_1`,
            url: DEPLOY_URL,
          },
          details: {
            access: "granted",
            title: "Deploy dpl_1",
            summary: "Ready in production",
            description: "Ready in production",
            visibility: "public",
            status: { state: "success", label: "Ready" },
            updatedAt: "2026-10-04T10:00:00.000Z",
            block: TREE,
            blockText: "Production deploy",
          },
        },
      });
      expect(value[1]).toMatchObject({ _tag: "Withheld", access: "forbidden" });
      expect(value[2]).toMatchObject({ _tag: "Failed", reason: "timeout" });
      expect(
        Array.map(calls, ({ installId, actorMemberId, data }) => [
          installId,
          actorMemberId,
          data.items.length,
        ]),
      ).toStrictEqual([
        ["install_deploys", "member_1", 2],
        ["install_status", "member_1", 1],
      ]);
      expect(calls[0]?.data.items[0]).toStrictEqual({
        kind: "deployment",
        patternId: "deployment",
        params: { team: "acme", project: "web", id: "dpl_1" },
        url: `${DEPLOY_URL}?tab=logs`,
      });
    }),
  );

  it.effect("keeps the pasted URL when the app answers with a link its patterns do not claim", () =>
    Effect.gen(function* () {
      const { value } = yield* run(
        { resolve: () => Effect.succeed([granted("https://evil.example.net/phish", "dpl_1")]) },
        (references) => references.resolveUrls({ organizationId: ORG, urls: [DEPLOY_URL] }),
      );

      expect(value[0]).toMatchObject({
        _tag: "Resolved",
        reference: { details: { url: DEPLOY_URL }, target: { url: DEPLOY_URL } },
      });
    }),
  );

  it.effect("fails a URL the app answers as unavailable instead of withholding it", () =>
    Effect.gen(function* () {
      const { value, writes } = yield* run(
        {
          resolve: () =>
            Effect.succeed([
              { url: DEPLOY_URL, access: "unavailable" },
              granted("https://deploys.example.com/acme/web/dpl_2", "dpl_2"),
            ]),
        },
        (references) =>
          references.resolveUrls({
            organizationId: ORG,
            memberId: "member_1",
            urls: [DEPLOY_URL, "https://deploys.example.com/acme/web/dpl_2"],
          }),
      );

      expect(value[0]).toMatchObject({ _tag: "Failed", url: DEPLOY_URL, reason: "unavailable" });
      expect(value[1]).toMatchObject({ _tag: "Resolved" });
      expect(writes).toStrictEqual([]);
    }),
  );

  it.effect(
    "sends at most twenty items per delivery and fails the URLs an app leaves unanswered",
    () =>
      Effect.gen(function* () {
        const urls = Array.makeBy(21, (n) => `https://deploys.example.com/acme/web/dpl_${n}`);
        const { value, calls } = yield* run(
          {
            resolve: ({ data }) =>
              Effect.succeed(
                Array.map(Array.take(data.items, 19), ({ url }) => granted(url, url.slice(-5))),
              ),
          },
          (references) => references.resolveUrls({ organizationId: ORG, urls }),
        );

        expect(Array.map(calls, ({ data }) => data.items.length)).toStrictEqual([20, 1]);
        expect(value[19]).toMatchObject({ _tag: "Failed", reason: "response_invalid" });
        expect(value[20]).toMatchObject({ _tag: "Resolved" });
      }),
  );
});

describe("AppReferences.resolveTarget", () => {
  const target = {
    provider: "integration" as const,
    appId: DEPLOY_APP,
    kind: "deployment",
    externalId: "dpl_1",
    identifier: `${DEPLOY_APP}:deployment:dpl_1`,
    url: DEPLOY_URL,
  };

  it.effect("resolves a stored target through its app and keeps a withheld answer's identity", () =>
    Effect.gen(function* () {
      const resolved = yield* run(
        { resolve: () => Effect.succeed([granted(DEPLOY_URL, "dpl_1")]) },
        (references) => references.resolveTarget({ organizationId: ORG, target }),
      );
      const withheld = yield* run(
        { resolve: () => Effect.succeed([{ url: DEPLOY_URL, access: "notFound" }]) },
        (references) => references.resolveTarget({ organizationId: ORG, target }),
      );

      expect(resolved.value).toMatchObject({
        target,
        details: { access: "granted", title: "Deploy dpl_1" },
      });
      expect(withheld.value).toStrictEqual({
        target,
        details: { ...target, title: "", description: null, access: "notFound" },
      });
    }),
  );

  it.effect(
    "fails as unavailable, persisting nothing, when the app cannot answer for the item",
    () =>
      Effect.gen(function* () {
        const unavailable = yield* run(
          { resolve: () => Effect.succeed([{ url: DEPLOY_URL, access: "unavailable" }]) },
          (references) =>
            references.resolveTarget({ organizationId: ORG, memberId: "member_1", target }),
        ).pipe(Effect.exit);
        const recorded = yield* run(
          { resolve: () => Effect.succeed([{ url: DEPLOY_URL, access: "unavailable" }]) },
          (references) =>
            references
              .resolveTarget({ organizationId: ORG, memberId: "member_1", target })
              .pipe(Effect.exit),
        );
        const otherItem = yield* run(
          { resolve: () => Effect.succeed([granted(DEPLOY_URL, "dpl_moved")]) },
          (references) => references.resolveTarget({ organizationId: ORG, target }),
        ).pipe(Effect.exit);
        const failure = Exit.fail(
          new ExternalReferenceUnavailable({
            message: "The app that owns this reference couldn't resolve it right now",
          }),
        );

        expect(unavailable).toStrictEqual(failure);
        expect(recorded.writes).toStrictEqual([]);
        expect(otherItem).toStrictEqual(failure);
      }),
  );

  it.effect("fails with semantic reference errors the resolve job understands", () =>
    Effect.gen(function* () {
      const unmatched = yield* run({}, (references) =>
        references.resolveTarget({
          organizationId: ORG,
          target: { ...target, url: "https://deploys.example.com/acme" },
        }),
      ).pipe(Effect.exit);
      const timedOut = yield* run(
        {
          resolve: () => Effect.fail(new AppDeliveryTimeoutError({ deliveryClass: "interactive" })),
        },
        (references) => references.resolveTarget({ organizationId: ORG, target }),
      ).pipe(Effect.exit);

      expect(unmatched).toStrictEqual(
        Exit.fail(
          new ExternalReferenceInvalidTarget({
            message: "The app that owns this reference no longer recognizes its link",
          }),
        ),
      );
      expect(timedOut).toStrictEqual(
        Exit.fail(
          new ExternalReferenceUnavailable({
            message: "The app that owns this reference couldn't resolve it right now",
          }),
        ),
      );
    }),
  );
});

describe("AppReferences.search", () => {
  const search = (
    references: AppReferences,
    options: { readonly appId: string; readonly kind: string },
  ) =>
    references.search({
      organizationId: ORG,
      memberId: "member_1",
      query: "web",
      limit: 10,
      ...options,
    });

  it.effect("returns only results whose links the app's patterns claim", () =>
    Effect.gen(function* () {
      const { value } = yield* run(
        {
          search: () =>
            Effect.succeed([
              { url: DEPLOY_URL, title: "Deploy dpl_1" },
              { url: "https://elsewhere.example.com/x", title: "Elsewhere" },
            ]),
        },
        (references) => search(references, { appId: DEPLOY_APP, kind: "deployment" }),
      );

      expect(value).toStrictEqual([{ url: DEPLOY_URL, title: "Deploy dpl_1" }]);
    }),
  );

  it.effect(
    "refuses apps that are not installed, kinds that are not searchable and failed deliveries",
    () =>
      Effect.gen(function* () {
        const missing = yield* run({}, (references) =>
          search(references, { appId: "app_missing", kind: "deployment" }),
        ).pipe(Effect.exit);
        const unsearchable = yield* run({}, (references) =>
          search(references, { appId: STATUS_APP, kind: "incident" }),
        ).pipe(Effect.exit);
        const failed = yield* run(
          {
            search: () =>
              Effect.fail(new AppDeliveryTimeoutError({ deliveryClass: "interactive" })),
          },
          (references) => search(references, { appId: DEPLOY_APP, kind: "deployment" }),
        ).pipe(Effect.exit);

        expect(missing).toStrictEqual(
          Exit.fail(new IntegrationReferenceAppNotInstalledError({ appId: "app_missing" })),
        );
        expect(unsearchable).toStrictEqual(
          Exit.fail(
            new IntegrationReferenceKindNotSearchableError({ appId: STATUS_APP, kind: "incident" }),
          ),
        );
        expect(failed).toStrictEqual(
          Exit.fail(
            new IntegrationReferenceSearchUnavailableError({
              appId: DEPLOY_APP,
              reason: "timeout",
            }),
          ),
        );
      }),
  );
});
