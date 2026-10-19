import type { ExternalReferenceTarget } from "#schema/externalReferences/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { CONNECTOR_RESOURCE_DETAILS_VERSION } from "#schema/connectorResources";
import { ExternalReferenceUnavailable } from "#schema/externalReferences/index";
import { GithubReferences } from "#services/githubReferences/index";
import { GranolaReferences } from "#services/granolaReferences/index";
import { LinearIssues } from "#services/linearIssues/index";
import { ReintersectReferences } from "#services/reintersectReferences/index";
import { WebReferences } from "#services/webReferences/index";
import { ConnectorResources } from "./index";
import { referenceContextRevision } from "./revision";

const NOW = new Date("2026-09-22T10:00:00.000Z");

const NOTE_ID = "not_1d3tmYTlCICgjy";

const DOCUMENT_ID = "f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c";

const PULL_REQUEST = {
  provider: "github",
  kind: "pull_request",
  owner: "acme",
  repo: "repo",
  identifier: "acme/repo#12",
  url: "https://github.com/acme/repo/pull/12",
  title: "Fix upload",
  description: "Details",
  state: "merged",
  number: 12,
  draft: false,
  merged: true,
  author: "author",
  baseRef: "dev",
  headRef: "fix",
  additions: 30,
  deletions: 4,
  changedFiles: 2,
  checks: null,
  createdAt: "2026-09-20T00:00:00.000Z",
  updatedAt: "2026-09-21T00:00:00.000Z",
  mergedAt: "2026-09-21T00:00:00.000Z",
  closedAt: null,
} as never;

const ISSUE = {
  provider: "linear",
  identifier: "REI-123",
  url: "https://linear.app/acme/issue/REI-123",
  title: "Demo",
  description: null,
  status: "Done",
  assignee: null,
  priority: null,
  project: null,
  statusType: "completed",
  statusColor: null,
  priorityValue: null,
  teamName: null,
  updatedAt: null,
} as never;

const NOTE_DETAILS = {
  provider: "granola",
  identifier: NOTE_ID,
  url: `https://notes.granola.ai/d/${DOCUMENT_ID}`,
  title: "Quarterly yoghurt budget review",
  description: null,
  noteId: NOTE_ID,
  documentId: DOCUMENT_ID,
  folderIds: [],
} as never;

const WEB_TARGET = {
  provider: "web",
  kind: "page",
  identifier: "https://example.com/a",
  url: "https://example.com/a?utm_source=x",
} satisfies ExternalReferenceTarget;

const WEB_DETAILS = {
  provider: "web",
  kind: "page",
  identifier: "https://example.com/a",
  url: "https://example.com/a?utm_source=x",
  title: "",
  description: null,
  webPageId: "web_page_1",
  host: "example.com",
  siteName: null,
  ogType: null,
  publishedAt: null,
  author: null,
  lang: null,
  contentType: null,
  canonicalUrl: null,
  finalUrl: null,
  image: null,
  favicon: null,
  crawlStatus: "pending",
  failure: null,
  fetchedAt: null,
} as const;

const POST_TARGET = {
  provider: "reintersect",
  kind: "post",
  identifier: "post_1",
  url: "https://app.reintersect.com/circles/acme/posts/post_1",
} as ExternalReferenceTarget;

const RESTRICTED_POST = {
  provider: "reintersect",
  kind: "post",
  access: "restricted",
  identifier: "post_1",
  url: "https://app.reintersect.com/circles/acme/posts/post_1",
  title: "Conversation",
  description: null,
} as const;

const INTEGRATION_TARGET = {
  provider: "integration",
  appId: "cm8x2k1v40000abcd1234efgh",
  kind: "deployment",
  externalId: "dpl_9fJ2kQ",
  identifier: "cm8x2k1v40000abcd1234efgh:deployment:dpl_9fJ2kQ",
  url: "https://vercel.com/acme/web/dpl_9fJ2kQ",
} satisfies ExternalReferenceTarget;

const NOTE_TARGET = {
  provider: "granola",
  kind: "note",
  identifier: NOTE_ID,
  url: `https://notes.granola.ai/d/${NOTE_ID}`,
} satisfies ExternalReferenceTarget;

const SHARE_TARGET = {
  provider: "granola",
  kind: "share",
  identifier: "0c4181d7-a28c-4fa7-ac9a-736ac983924c",
  url: "https://notes.granola.ai/t/0c4181d7-a28c-4fa7-ac9a-736ac983924c",
} satisfies ExternalReferenceTarget;

interface UpdateCall {
  readonly where: unknown;
  readonly data: Record<string, unknown>;
  readonly select?: { readonly id: boolean };
}

interface UpsertCall {
  readonly where: unknown;
  readonly select?: { readonly id: boolean };
  readonly create: Record<string, unknown>;
  readonly update: Record<string, unknown>;
}

interface StoredContext {
  readonly id: string;
  readonly postId: string;
  readonly hostKey: string;
}

interface StoredOccurrence {
  readonly id: string;
  readonly sourceKind: string;
  readonly sourceId: string;
}

interface FixtureOptions {
  readonly stored?: ReadonlyArray<{
    readonly details: unknown;
    readonly externalRef: string;
    readonly title?: string;
    readonly description?: string;
    readonly state: string | null;
    readonly goneAt?: Date | null;
    readonly resolveAttemptedAt?: Date | null;
    readonly resolveAttempts?: number;
    readonly authorLogin?: string | null;
    readonly authorName?: string | null;
    readonly authorAvatarUrl?: string | null;
  }>;
  readonly onUpsert?: (call: UpsertCall) => void;
  readonly onUpdate?: (call: UpdateCall) => void;
  readonly occupied?: boolean;
  readonly contentHash?: string | null;
  readonly contexts?: Readonly<Record<string, ReadonlyArray<StoredContext>>>;
  readonly onContextMove?: (call: unknown) => void;
  readonly occurrences?: Readonly<Record<string, ReadonlyArray<StoredOccurrence>>>;
  readonly onOccurrenceMove?: (call: unknown) => void;
  readonly onDecisionResourceMove?: (call: unknown) => void;
  readonly onDelete?: () => void;
  readonly onResolve?: (options: unknown) => void;
  readonly onStep?: (step: "begin" | "lock" | "read") => void;
}

const prisma = (options: FixtureOptions) =>
  Layer.succeed(PrismaService, {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Effect.zipRight(
        Effect.sync(() => options.onStep?.("begin")),
        effect,
      ),
    $queryRaw: () => Effect.sync(() => options.onStep?.("lock")).pipe(Effect.as([])),
    connectorResource: {
      findFirst: () => Effect.succeed(null),
      findMany: () =>
        Effect.sync(() => options.onStep?.("read")).pipe(Effect.as(options.stored ?? [])),
      findUnique: () => Effect.succeed(options.occupied === true ? { id: "row_1" } : null),
      update: (call: UpdateCall) =>
        Effect.sync(() => {
          options.onUpdate?.(call);
          return { id: "row_1" };
        }),
      delete: () =>
        Effect.sync(() => {
          options.onDelete?.();
          return { id: "row_1" };
        }),
      upsert: (call: UpsertCall) =>
        Effect.sync(() => {
          options.onUpsert?.(call);
          return { id: "row_1" };
        }),
    },
    postResource: {
      findMany: () => Effect.succeed([]),
      updateMany: () => Effect.succeed({ count: 0 }),
    },
    teamMessageBoardPostDecisionResource: {
      updateMany: (call: unknown) =>
        Effect.sync(() => {
          options.onDecisionResourceMove?.(call);
          return { count: 1 };
        }),
    },
    referenceContext: {
      findMany: (call: { readonly where: { readonly externalRef: string } }) =>
        Effect.succeed(options.contexts?.[call.where.externalRef] ?? []),
      updateMany: (call: unknown) => {
        options.onContextMove?.(call);

        return Effect.succeed({ count: 0 });
      },
    },
    referenceOccurrence: {
      findMany: (call: { readonly where: { readonly externalRef: string } }) =>
        Effect.succeed(options.occurrences?.[call.where.externalRef] ?? []),
      updateMany: (call: unknown) => {
        options.onOccurrenceMove?.(call);

        return Effect.succeed({ count: 0 });
      },
    },
    webPage: {
      findUnique: () => Effect.succeed({ contentHash: options.contentHash ?? null }),
    },
  } as never);

const fixture = (options: FixtureOptions = {}) =>
  Layer.mergeAll(
    prisma(options),
    Layer.succeed(
      GithubReferences,
      GithubReferences.make({
        resolve: () => Effect.succeed(PULL_REQUEST),
        readMaterial: () => Effect.die("Unexpected GitHub material read"),
        search: () => Effect.die("Unexpected GitHub search"),
      }),
    ),
    Layer.succeed(
      LinearIssues,
      LinearIssues.make({
        resolve: () => Effect.succeed(ISSUE),
        resolveProject: () => Effect.die("Unexpected project lookup"),
        resolveCycle: () => Effect.die("Unexpected cycle lookup"),
        readIssueMaterial: () => Effect.die("Unexpected issue material read"),
        search: () => Effect.die("Unexpected search"),
      }),
    ),
    Layer.succeed(
      GranolaReferences,
      GranolaReferences.make({
        resolve: () => Effect.succeed({ details: NOTE_DETAILS, target: NOTE_TARGET }),
        readNoteMaterial: () => Effect.die("Unexpected note material read"),
      }),
    ),
    Layer.succeed(
      WebReferences,
      WebReferences.make({
        resolve: (resolveOptions) => {
          options.onResolve?.(resolveOptions);

          return Effect.succeed(WEB_DETAILS);
        },
      }),
    ),
    Layer.succeed(
      ReintersectReferences,
      ReintersectReferences.make({
        resolve: (resolveOptions) => {
          options.onResolve?.(resolveOptions);

          return Effect.succeed(RESTRICTED_POST);
        },
      }),
    ),
  );

const withService = <A, E>(
  effect: (service: ConnectorResources) => Effect.Effect<A, E, never>,
  options: FixtureOptions = {},
) =>
  Effect.flatMap(ConnectorResources, effect).pipe(
    Effect.provide(ConnectorResources.Default.pipe(Layer.provide(fixture(options)))),
  );

describe("ConnectorResources.resolveExternalReference", () => {
  it.effect("routes a GitHub target to the GitHub fetcher", () =>
    Effect.gen(function* () {
      const target = {
        provider: "github",
        kind: "pull_request",
        owner: "acme",
        repo: "repo",
        number: 12,
        url: "https://github.com/acme/repo/pull/12",
      } as ExternalReferenceTarget;
      const resolved = yield* withService((service) =>
        service.resolveExternalReference({ orgId: "org_1", target }),
      );

      expect(resolved.details).toStrictEqual(PULL_REQUEST);
      expect(resolved.target).toStrictEqual(target);
    }),
  );

  it.effect("routes a Linear target to the Linear fetcher", () =>
    Effect.gen(function* () {
      const target = { provider: "linear", identifier: "REI-123" } as ExternalReferenceTarget;
      const resolved = yield* withService((service) =>
        service.resolveExternalReference({ orgId: "org_1", target }),
      );

      expect(resolved.details).toStrictEqual(ISSUE);
      expect(resolved.target).toStrictEqual(target);
    }),
  );

  it.effect("answers a Granola share with the note target it names", () =>
    Effect.gen(function* () {
      const resolved = yield* withService((service) =>
        service.resolveExternalReference({ orgId: "org_1", target: SHARE_TARGET }),
      );

      expect(resolved.target).toStrictEqual(NOTE_TARGET);
    }),
  );

  it.effect("routes a web target to the crawl cache with its trigger and requester", () =>
    Effect.gen(function* () {
      const calls: unknown[] = [];
      const requestedBy = { memberId: "member_1", orgId: "org_1", userId: "user_1" };
      const resolved = yield* withService(
        (service) =>
          service.resolveExternalReference({
            orgId: "org_1",
            target: WEB_TARGET,
            trigger: "hover",
            requestedBy,
          }),
        { onResolve: (call) => calls.push(call) },
      );

      expect(resolved).toStrictEqual({ details: WEB_DETAILS, target: WEB_TARGET });
      expect(calls).toStrictEqual([
        { orgId: "org_1", target: WEB_TARGET, trigger: "hover", requestedBy },
      ]);
    }),
  );

  it.effect("resolves a web target from a sweep when no trigger is named", () =>
    Effect.gen(function* () {
      const calls: unknown[] = [];

      yield* withService(
        (service) => service.resolveExternalReference({ orgId: "org_1", target: WEB_TARGET }),
        { onResolve: (call) => calls.push(call) },
      );

      expect(calls).toStrictEqual([{ orgId: "org_1", target: WEB_TARGET, trigger: "sweep" }]);
    }),
  );

  it.effect("routes a Reintersect target with the viewer session", () =>
    Effect.gen(function* () {
      const calls: unknown[] = [];
      const session = { memberId: "member_1", orgId: "org_1", userId: "user_1" };
      const resolved = yield* withService(
        (service) =>
          service.resolveExternalReference({ orgId: "org_1", target: POST_TARGET, session }),
        { onResolve: (call) => calls.push(call) },
      );

      expect(resolved).toStrictEqual({ details: RESTRICTED_POST, target: POST_TARGET });
      expect(calls).toStrictEqual([{ orgId: "org_1", target: POST_TARGET, session }]);
    }),
  );

  it.effect("answers unavailable for an app reference where app references are not wired", () =>
    Effect.gen(function* () {
      const calls: unknown[] = [];
      const upserts: UpsertCall[] = [];
      const exit = yield* withService(
        (service) =>
          service
            .resolveExternalReference({ orgId: "org_1", target: INTEGRATION_TARGET })
            .pipe(Effect.exit),
        { onResolve: (call) => calls.push(call), onUpsert: (call) => upserts.push(call) },
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new ExternalReferenceUnavailable({ message: "App references can't be resolved here." }),
        ),
      );
      expect(calls).toStrictEqual([]);
      expect(upserts).toStrictEqual([]);
    }),
  );
});

describe("ConnectorResources.writeConnectorResourceSnapshot", () => {
  it.effect("writes one synced row and clears the tombstone and the attempts", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: PULL_REQUEST,
            now: NOW,
            organizationId: "org_1",
            target: {
              provider: "github",
              kind: "pull_request",
              owner: "acme",
              repo: "repo",
              number: 12,
              url: "https://github.com/acme/repo/pull/12",
            } as ExternalReferenceTarget,
          }),
        { onUpsert: (call) => upserts.push(call) },
      );

      expect(written.externalRef).toBe("github:pr:acme/repo#12");
      expect(written.previous).toBeNull();
      expect(written.next.state).toBe("merged");
      expect(upserts).toHaveLength(1);
      expect(upserts[0]?.where).toStrictEqual({
        organizationId_externalRef: {
          organizationId: "org_1",
          externalRef: "github:pr:acme/repo#12",
        },
      });
      expect(upserts[0]?.update).toMatchObject({
        syncedAt: NOW,
        goneAt: null,
        resolveAttemptedAt: null,
        resolveAttempts: 0,
        url: "https://github.com/acme/repo/pull/12",
      });
      expect(upserts[0]?.create).toMatchObject({
        organizationId: "org_1",
        provider: "Github",
        externalRef: "github:pr:acme/repo#12",
      });
      expect(upserts[0]?.update.details).toMatchObject({
        _tag: "github",
        version: CONNECTOR_RESOURCE_DETAILS_VERSION,
      });
    }),
  );

  it.effect("reports the row it replaced so a caller can see a terminal transition", () =>
    Effect.gen(function* () {
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: ISSUE,
            now: NOW,
            organizationId: "org_1",
            target: { provider: "linear", identifier: "REI-123" } as ExternalReferenceTarget,
          }),
        {
          stored: [
            {
              details: { _tag: "linear", kind: "issue", stateType: "started" },
              externalRef: "linear:issue:REI-123",
              state: "In progress",
            },
          ],
        },
      );

      expect(written.previous).toStrictEqual({
        details: { _tag: "linear", kind: "issue", stateType: "started" },
        state: "In progress",
      });
      expect(written.next.state).toBe("Done");
    }),
  );

  it.effect("keeps the stored author columns a resolver read cannot name", () =>
    Effect.gen(function* () {
      const updates: UpdateCall[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: ISSUE,
            now: NOW,
            organizationId: "org_1",
            target: { provider: "linear", identifier: "REI-123" } as ExternalReferenceTarget,
          }),
        {
          onUpdate: (call) => updates.push(call),
          stored: [
            {
              details: { _tag: "linear", kind: "issue", issueId: "issue_1" },
              externalRef: "linear:issue:REI-123",
              state: "In progress",
              authorLogin: null,
              authorName: "Bruno St John",
              authorAvatarUrl: "https://linear.app/avatars/u2.png",
            },
          ],
        },
      );

      expect(updates[0]?.data).toMatchObject({
        authorLogin: null,
        authorName: "Bruno St John",
        authorAvatarUrl: "https://linear.app/avatars/u2.png",
      });
    }),
  );

  it.effect("prefers the author a provider read names over the stored one", () =>
    Effect.gen(function* () {
      const updates: UpdateCall[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: PULL_REQUEST,
            now: NOW,
            organizationId: "org_1",
            target: {
              provider: "github",
              kind: "pull_request",
              owner: "acme",
              repo: "repo",
              number: 12,
              url: "https://github.com/acme/repo/pull/12",
            } as ExternalReferenceTarget,
          }),
        {
          onUpdate: (call) => updates.push(call),
          stored: [
            {
              details: { _tag: "github", kind: "pull_request", number: 12 },
              externalRef: "github:pr:acme/repo#12",
              state: "open",
              authorLogin: "stale",
              authorName: "Stale Name",
              authorAvatarUrl: "https://avatars.githubusercontent.com/u/9",
            },
          ],
        },
      );

      expect(updates[0]?.data).toMatchObject({
        authorLogin: "author",
        authorName: "Stale Name",
        authorAvatarUrl: "https://avatars.githubusercontent.com/u/9",
      });
    }),
  );

  it.effect("moves a Granola row off the ref the note replaced", () =>
    Effect.gen(function* () {
      const updates: unknown[] = [];
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: NOTE_DETAILS,
            from: `granola:doc:${DOCUMENT_ID}`,
            now: NOW,
            organizationId: "org_1",
            target: NOTE_TARGET,
          }),
        {
          onUpdate: (call) => updates.push(call),
          stored: [
            {
              details: { _tag: "granola" },
              externalRef: `granola:doc:${DOCUMENT_ID}`,
              state: null,
            },
          ],
        },
      );

      expect(written.externalRef).toBe(`granola:note:${NOTE_ID}`);
      expect(updates[0]).toStrictEqual({
        where: {
          organizationId_externalRef: {
            organizationId: "org_1",
            externalRef: `granola:doc:${DOCUMENT_ID}`,
          },
        },
        data: { externalRef: `granola:note:${NOTE_ID}` },
      });
      expect(updates).toHaveLength(2);
      expect(updates[1]).toMatchObject({
        where: {
          organizationId_externalRef: {
            organizationId: "org_1",
            externalRef: `granola:note:${NOTE_ID}`,
          },
        },
        select: { id: true },
      });
    }),
  );

  it.effect("writes the source snapshot when merging onto an occupied canonical reference", () =>
    Effect.gen(function* () {
      const first: UpsertCall[] = [];
      const write = withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: NOTE_DETAILS,
            now: NOW,
            organizationId: "org_1",
            target: NOTE_TARGET,
          }),
        { onUpsert: (call) => first.push(call) },
      );
      yield* write;
      const updates: UpdateCall[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: NOTE_DETAILS,
            from: `granola:doc:${DOCUMENT_ID}`,
            now: new Date(NOW.getTime() + 60_000),
            organizationId: "org_1",
            target: NOTE_TARGET,
          }),
        {
          occupied: true,
          stored: [
            { ...first[0]?.update, externalRef: `granola:doc:${DOCUMENT_ID}` } as NonNullable<
              FixtureOptions["stored"]
            >[number],
          ],
          onUpdate: (call) => updates.push(call),
        },
      );

      expect(updates).toHaveLength(1);
      expect(updates[0]?.data).toMatchObject({
        ...first[0]?.update,
        syncedAt: new Date(NOW.getTime() + 60_000),
      });
      expect(updates[0]?.select).toStrictEqual({ id: true });
    }),
  );
});

const DEPLOY_TARGET = {
  provider: "integration",
  appId: "app_1",
  kind: "deployment",
  externalId: "dpl_1",
  identifier: "app_1:deployment:dpl_1",
  url: "https://deploys.example.com/acme/dpl_1",
} as const;

const grantedDeploy = (visibility: "public" | "restricted") =>
  ({
    ...DEPLOY_TARGET,
    title: "web: dpl_1",
    description: "Deployment dpl_1 is building.",
    access: "granted",
    summary: "Deployment dpl_1 is building.",
    visibility,
  }) as const;

const withheldDeploy = {
  ...DEPLOY_TARGET,
  title: "",
  description: null,
  access: "forbidden",
} as const;

describe("ConnectorResources.writeConnectorResourceSnapshot for app references", () => {
  it.effect.each([
    ["restricted", true],
    ["public", false],
  ] as const)("marks a granted %s reference restricted=%s", ([visibility, restricted]) =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: grantedDeploy(visibility),
            now: NOW,
            organizationId: "org_1",
            target: DEPLOY_TARGET,
          }),
        { onUpsert: (call) => upserts.push(call) },
      );

      expect(upserts[0]?.update).toMatchObject({ restricted });
    }),
  );

  it.effect("keeps a granted row when a member's or a background resolve is withheld", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];
      const stored = {
        externalRef: "integration:app_1:deployment:dpl_1",
        title: "web: dpl_1",
        description: "Deployment dpl_1 is building.",
        state: "Building",
        details: {
          _tag: "integration",
          version: CONNECTOR_RESOURCE_DETAILS_VERSION,
          access: "granted",
        },
      };

      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: withheldDeploy,
            now: NOW,
            organizationId: "org_1",
            target: DEPLOY_TARGET,
          }),
        { stored: [stored], onUpsert: (call) => upserts.push(call) },
      );

      expect(upserts).toHaveLength(0);
      expect(written.next).toStrictEqual({ details: stored.details, state: "Building" });
      expect(written.revision.previous).toBe(written.revision.next);
    }),
  );

  it.effect("reads the stored row under a lock inside the write transaction", () =>
    Effect.gen(function* () {
      const steps: Array<string> = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: withheldDeploy,
            now: NOW,
            organizationId: "org_1",
            target: DEPLOY_TARGET,
          }),
        { onStep: (step) => steps.push(step) },
      );

      expect(steps).toStrictEqual(["begin", "lock", "read"]);
    }),
  );

  it.effect("stores a withheld first answer as a restricted row", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: withheldDeploy,
            now: NOW,
            organizationId: "org_1",
            target: DEPLOY_TARGET,
          }),
        { onUpsert: (call) => upserts.push(call) },
      );

      expect(upserts[0]?.update).toMatchObject({ restricted: true, description: "" });
    }),
  );
});

describe("ConnectorResources.writeConnectorResourceSnapshot for crawled and internal records", () => {
  it.effect("stamps the page on a pending web row and leaves it unsynced", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: WEB_DETAILS,
            now: NOW,
            organizationId: "org_1",
            target: WEB_TARGET,
          }),
        { contentHash: "hash_1", onUpsert: (call) => upserts.push(call) },
      );

      expect(written.externalRef).toBe("web:https://example.com/a");
      expect(upserts[0]?.create).toMatchObject({ provider: "Web", webPageId: "web_page_1" });
      expect(upserts[0]?.update).toMatchObject({ webPageId: "web_page_1", syncedAt: null });
      expect(written.revision).toStrictEqual({
        previous: null,
        next: referenceContextRevision({
          title: "example.com",
          description: "",
          state: null,
          details: upserts[0]?.update.details,
          bodyRevision: "hash_1",
        }),
      });
    }),
  );

  it.effect("syncs a web row once the crawl settled", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: { ...WEB_DETAILS, crawlStatus: "ready", title: "A page" },
            now: NOW,
            organizationId: "org_1",
            target: WEB_TARGET,
          }),
        { onUpsert: (call) => upserts.push(call) },
      );

      expect(upserts[0]?.update).toMatchObject({ webPageId: "web_page_1", syncedAt: NOW });
    }),
  );

  it.effect("stores a withheld app reference under the integration provider", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: {
              ...INTEGRATION_TARGET,
              title: "vercel.com",
              description: null,
              access: "notFound",
            },
            now: NOW,
            organizationId: "org_1",
            target: INTEGRATION_TARGET,
          }),
        { onUpsert: (call) => upserts.push(call) },
      );

      expect(written.externalRef).toBe(`integration:${INTEGRATION_TARGET.identifier}`);
      expect(upserts[0]?.create).toMatchObject({
        provider: "Integration",
        title: "vercel.com",
        syncedAt: NOW,
        details: {
          _tag: "integration",
          version: CONNECTOR_RESOURCE_DETAILS_VERSION,
          access: "notFound",
        },
      });
    }),
  );

  it.effect("counts restricted Reintersect details as synced", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: RESTRICTED_POST,
            now: NOW,
            organizationId: "org_1",
            target: POST_TARGET,
          }),
        { onUpsert: (call) => upserts.push(call) },
      );

      expect(written.externalRef).toBe("reintersect:post:post_1");
      expect(upserts[0]?.create).toMatchObject({ provider: "Reintersect", syncedAt: NOW });
      expect(upserts[0]?.update).not.toHaveProperty("webPageId");
    }),
  );

  it.effect("keeps the revision when only the stored details move", () =>
    Effect.gen(function* () {
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: ISSUE,
            now: NOW,
            organizationId: "org_1",
            target: { provider: "linear", identifier: "REI-123" } as ExternalReferenceTarget,
          }),
        {
          stored: [
            {
              details: { _tag: "linear", kind: "issue", issueId: "issue_1" },
              externalRef: "linear:issue:REI-123",
              title: "Demo",
              description: "",
              state: "Done",
            },
          ],
        },
      );

      expect(written.revision.previous).toBe(written.revision.next);
    }),
  );

  it.effect("moves the revision when the record state changes", () =>
    Effect.gen(function* () {
      const written = yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: ISSUE,
            now: NOW,
            organizationId: "org_1",
            target: { provider: "linear", identifier: "REI-123" } as ExternalReferenceTarget,
          }),
        {
          stored: [
            {
              details: { _tag: "linear", kind: "issue" },
              externalRef: "linear:issue:REI-123",
              title: "Demo",
              description: "",
              state: "In progress",
            },
          ],
        },
      );

      expect(written.revision.previous).toBe(
        referenceContextRevision({
          title: "Demo",
          description: "",
          state: "In progress",
          details: { _tag: "linear", kind: "issue" },
          bodyRevision: null,
        }),
      );
      expect(written.revision.previous).not.toBe(written.revision.next);
    }),
  );

  it.effect("moves reference contexts onto the ref that already holds the note", () =>
    Effect.gen(function* () {
      const moves: unknown[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: NOTE_DETAILS,
            from: `granola:doc:${DOCUMENT_ID}`,
            now: NOW,
            organizationId: "org_1",
            target: NOTE_TARGET,
          }),
        {
          occupied: true,
          onContextMove: (call) => moves.push(call),
          contexts: {
            [`granola:doc:${DOCUMENT_ID}`]: [
              { id: "context_1", postId: "post_1", hostKey: "post" },
              { id: "context_2", postId: "post_2", hostKey: "post" },
              { id: "context_3", postId: "post_1", hostKey: "comment_1" },
            ],
            [`granola:note:${NOTE_ID}`]: [{ id: "context_4", postId: "post_1", hostKey: "post" }],
          },
          stored: [
            {
              details: { _tag: "granola" },
              externalRef: `granola:doc:${DOCUMENT_ID}`,
              state: null,
            },
          ],
        },
      );

      expect(moves).toStrictEqual([
        {
          where: { id: { in: ["context_2", "context_3"] } },
          data: { externalRef: `granola:note:${NOTE_ID}` },
        },
      ]);
    }),
  );

  it.effect("moves reference occurrences onto the ref that already holds the note", () =>
    Effect.gen(function* () {
      const moves: unknown[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: NOTE_DETAILS,
            from: `granola:doc:${DOCUMENT_ID}`,
            now: NOW,
            organizationId: "org_1",
            target: NOTE_TARGET,
          }),
        {
          occupied: true,
          onOccurrenceMove: (call) => moves.push(call),
          occurrences: {
            [`granola:doc:${DOCUMENT_ID}`]: [
              { id: "occurrence_1", sourceKind: "post", sourceId: "post_1" },
              { id: "occurrence_2", sourceKind: "post", sourceId: "post_2" },
              { id: "occurrence_3", sourceKind: "reply", sourceId: "post_1" },
            ],
            [`granola:note:${NOTE_ID}`]: [
              { id: "occurrence_4", sourceKind: "post", sourceId: "post_1" },
            ],
          },
          stored: [
            {
              details: { _tag: "granola" },
              externalRef: `granola:doc:${DOCUMENT_ID}`,
              state: null,
            },
          ],
        },
      );

      expect(moves).toStrictEqual([
        {
          where: { id: { in: ["occurrence_2", "occurrence_3"] } },
          data: { externalRef: `granola:note:${NOTE_ID}` },
        },
      ]);
    }),
  );
  it.effect(
    "repoints decision resources before deleting a merged alias without rewriting citation refs",
    () =>
      Effect.gen(function* () {
        const moves: unknown[] = [];
        const expected = {
          where: {
            organizationId: "org_1",
            resource: { organizationId: "org_1", externalRef: `granola:doc:${DOCUMENT_ID}` },
          },
          data: { connectorResourceId: "row_1" },
        };

        yield* withService(
          (service) =>
            service.writeConnectorResourceSnapshot({
              details: NOTE_DETAILS,
              from: `granola:doc:${DOCUMENT_ID}`,
              now: NOW,
              organizationId: "org_1",
              target: NOTE_TARGET,
            }),
          {
            occupied: true,
            stored: [
              {
                details: { _tag: "granola" },
                externalRef: `granola:doc:${DOCUMENT_ID}`,
                state: null,
              },
            ],
            onDecisionResourceMove: (call) => moves.push(call),
            onDelete: () => expect(moves).toEqual([expected]),
          },
        );

        expect(moves).toEqual([expected]);
      }),
  );
});

describe("ConnectorResources.writeConnectorResourceSnapshot without a change", () => {
  const PULL_REQUEST_TARGET = {
    provider: "github",
    kind: "pull_request",
    owner: "acme",
    repo: "repo",
    number: 12,
    url: "https://github.com/acme/repo/pull/12",
  } as ExternalReferenceTarget;

  const writeAt = (now: Date, options: FixtureOptions) =>
    withService(
      (service) =>
        service.writeConnectorResourceSnapshot({
          details: PULL_REQUEST,
          now,
          organizationId: "org_1",
          target: PULL_REQUEST_TARGET,
        }),
      options,
    );

  it.effect("skips fresh snapshots and renews only the sync stamp once stale", () =>
    Effect.gen(function* () {
      const first: UpsertCall[] = [];
      const written = yield* writeAt(NOW, { onUpsert: (call) => first.push(call) });
      const stored = {
        ...first[0]?.update,
        externalRef: written.externalRef,
      } as NonNullable<FixtureOptions["stored"]>[number];
      const repeated: unknown[] = [];
      const renewed: UpdateCall[] = [];

      yield* writeAt(new Date(NOW.getTime() + 10_000), {
        stored: [stored],
        onUpsert: (call) => repeated.push(call),
        onUpdate: (call) => repeated.push(call),
      });
      yield* writeAt(new Date(NOW.getTime() + 60_000), {
        stored: [stored],
        onUpdate: (call) => renewed.push(call),
        onUpsert: () => {
          throw new Error("Existing rows must use update");
        },
      });

      expect(first).toHaveLength(1);
      expect(repeated).toStrictEqual([]);
      expect(renewed).toHaveLength(1);
      expect(renewed[0]?.data).toStrictEqual({ syncedAt: new Date(NOW.getTime() + 60_000) });
      expect(renewed[0]?.select).toStrictEqual({ id: true });
      expect(first[0]?.select).toStrictEqual({ id: true });
    }),
  );

  it.effect("writes a row whose stored content differs from the snapshot", () =>
    Effect.gen(function* () {
      const first: UpsertCall[] = [];
      const written = yield* writeAt(NOW, { onUpsert: (call) => first.push(call) });
      const stored = {
        ...first[0]?.update,
        externalRef: written.externalRef,
        title: "An older title",
      } as NonNullable<FixtureOptions["stored"]>[number];
      const updates: UpdateCall[] = [];

      yield* writeAt(new Date(NOW.getTime() + 10_000), {
        stored: [stored],
        onUpdate: (call) => updates.push(call),
      });

      expect(updates).toHaveLength(1);
      expect(updates[0]?.data).toMatchObject({
        title: "Fix upload",
        syncedAt: new Date(NOW.getTime() + 10_000),
      });
      expect(updates[0]?.select).toStrictEqual({ id: true });
    }),
  );

  it.effect("clears failed resolution state even when content matches", () =>
    Effect.gen(function* () {
      const first: UpsertCall[] = [];
      const written = yield* writeAt(NOW, { onUpsert: (call) => first.push(call) });
      const stored = {
        ...first[0]?.update,
        externalRef: written.externalRef,
        goneAt: NOW,
        resolveAttempts: 2,
        resolveAttemptedAt: NOW,
      } as NonNullable<FixtureOptions["stored"]>[number];
      const updates: UpdateCall[] = [];

      yield* writeAt(new Date(NOW.getTime() + 60_000), {
        stored: [stored],
        onUpdate: (call) => updates.push(call),
      });

      expect(updates).toHaveLength(1);
      expect(updates[0]?.data).toMatchObject({
        title: "Fix upload",
        goneAt: null,
        resolveAttempts: 0,
        resolveAttemptedAt: null,
      });
    }),
  );
});
