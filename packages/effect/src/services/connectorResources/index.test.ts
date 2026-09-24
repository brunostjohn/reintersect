import type { ExternalReferenceTarget } from "#schema/externalReferences/index";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { GithubReferences } from "#services/githubReferences/index";
import { GranolaReferences } from "#services/granolaReferences/index";
import { LinearIssues } from "#services/linearIssues/index";
import { ConnectorResources } from "./index";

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

interface UpsertCall {
  readonly where: unknown;
  readonly create: Record<string, unknown>;
  readonly update: Record<string, unknown>;
}

interface FixtureOptions {
  readonly stored?: ReadonlyArray<{
    readonly details: unknown;
    readonly externalRef: string;
    readonly state: string | null;
    readonly authorLogin?: string | null;
    readonly authorName?: string | null;
    readonly authorAvatarUrl?: string | null;
  }>;
  readonly onUpsert?: (call: UpsertCall) => void;
  readonly onUpdate?: (call: unknown) => void;
  readonly occupied?: boolean;
}

const prisma = (options: FixtureOptions) =>
  Layer.succeed(PrismaService, {
    $transaction: (effect: unknown) => effect,
    connectorResource: {
      findFirst: () => Effect.succeed(null),
      findMany: () => Effect.succeed(options.stored ?? []),
      findUnique: () => Effect.succeed(options.occupied === true ? { id: "row_1" } : null),
      update: (call: unknown) => {
        options.onUpdate?.(call);

        return Effect.succeed({ id: "row_1" });
      },
      delete: () => Effect.succeed({ id: "row_1" }),
      upsert: (call: UpsertCall) => {
        options.onUpsert?.(call);

        return Effect.succeed({ id: "row_1" });
      },
    },
    postResource: {
      findMany: () => Effect.succeed([]),
      updateMany: () => Effect.succeed({ count: 0 }),
    },
  } as never);

const fixture = (options: FixtureOptions = {}) =>
  Layer.mergeAll(
    prisma(options),
    Layer.succeed(
      GithubReferences,
      GithubReferences.make({
        resolve: () => Effect.succeed(PULL_REQUEST),
        search: () => Effect.die("Unexpected GitHub search"),
      }),
    ),
    Layer.succeed(
      LinearIssues,
      LinearIssues.make({
        resolve: () => Effect.succeed(ISSUE),
        resolveProject: () => Effect.die("Unexpected project lookup"),
        resolveCycle: () => Effect.die("Unexpected cycle lookup"),
        search: () => Effect.die("Unexpected search"),
      }),
    ),
    Layer.succeed(
      GranolaReferences,
      GranolaReferences.make({
        resolve: () => Effect.succeed({ details: NOTE_DETAILS, target: NOTE_TARGET }),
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
      expect(upserts[0]?.update.details).toMatchObject({ _tag: "github", version: 2 });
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
      const upserts: UpsertCall[] = [];

      yield* withService(
        (service) =>
          service.writeConnectorResourceSnapshot({
            details: ISSUE,
            now: NOW,
            organizationId: "org_1",
            target: { provider: "linear", identifier: "REI-123" } as ExternalReferenceTarget,
          }),
        {
          onUpsert: (call) => upserts.push(call),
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

      expect(upserts[0]?.update).toMatchObject({
        authorLogin: null,
        authorName: "Bruno St John",
        authorAvatarUrl: "https://linear.app/avatars/u2.png",
      });
      expect(upserts[0]?.create).toMatchObject({ authorName: "Bruno St John" });
    }),
  );

  it.effect("prefers the author a provider read names over the stored one", () =>
    Effect.gen(function* () {
      const upserts: UpsertCall[] = [];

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
          onUpsert: (call) => upserts.push(call),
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

      expect(upserts[0]?.update).toMatchObject({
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
      expect(updates).toStrictEqual([
        {
          where: {
            organizationId_externalRef: {
              organizationId: "org_1",
              externalRef: `granola:doc:${DOCUMENT_ID}`,
            },
          },
          data: { externalRef: `granola:note:${NOTE_ID}` },
        },
      ]);
    }),
  );
});
