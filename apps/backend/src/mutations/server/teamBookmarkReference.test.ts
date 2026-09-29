import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { WebPageCrawlSchedulerLive } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { parseWebReferenceUrl, webRef } from "@reintersect/effect/schema";
import {
  ConnectorResources,
  GithubReferences,
  GranolaReferences,
  LinearIssues,
  ReintersectReferences,
  WebPages,
  WebReferences,
} from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { teamBookmarkServerMutators } from "#mutations/server/teamBookmark";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const unexpected = (provider: string) => () => Effect.die(`Unexpected ${provider} lookup`);

const ProviderStubsLayer = Layer.mergeAll(
  Layer.succeed(
    GithubReferences,
    GithubReferences.make({
      resolve: unexpected("GitHub"),
      search: unexpected("GitHub"),
      readMaterial: unexpected("GitHub"),
    }),
  ),
  Layer.succeed(
    GranolaReferences,
    GranolaReferences.make({
      resolve: unexpected("Granola"),
      readNoteMaterial: unexpected("Granola"),
    }),
  ),
  Layer.succeed(
    LinearIssues,
    LinearIssues.make({
      resolve: unexpected("Linear"),
      search: unexpected("Linear"),
      resolveProject: unexpected("Linear"),
      resolveCycle: unexpected("Linear"),
      readIssueMaterial: unexpected("Linear"),
    }),
  ),
  Layer.succeed(
    ReintersectReferences,
    ReintersectReferences.make({ resolve: unexpected("Reintersect") }),
  ),
);

const WebReferencesLayer = WebReferences.Default.pipe(
  Layer.provideMerge(Layer.merge(WebPages.Default, WebPageCrawlSchedulerLive)),
);

const TestLayer = ConnectorResources.Default.pipe(
  Layer.provideMerge(Layer.merge(ProviderStubsLayer, WebReferencesLayer)),
  Layer.provideMerge(createServerTestLayer({ seed: true })),
);

const expectedRef = (href: string) => webRef(parseWebReferenceUrl(href)?.identifier ?? "");

const addBookmark = Effect.fn("test.addBookmark")(function* (href: string | null, kind = "link") {
  const id = createId();

  yield* runMutator(teamBookmarkServerMutators.add, {
    args: {
      id,
      teamId: ALL_HANDS_TEAM_ID,
      parentId: null,
      kind: kind === "folder" ? ("folder" as const) : ("link" as const),
      name: "Docs",
      href,
      emoji: null,
      position: "a0",
    },
    ctx,
  });

  return id;
});

const occurrencesOf = (bookmarkId: string) =>
  PrismaService.pipe(
    Effect.flatMap((db) =>
      db.referenceOccurrence.findMany({ where: { sourceKind: "bookmark", sourceId: bookmarkId } }),
    ),
  );

const linkSyncRefs = BackgroundJobsTest.pipe(
  Effect.flatMap(({ getScheduledJobs }) => getScheduledJobs),
  Effect.map((jobs) =>
    jobs
      .filter(({ jobId }) => jobId === "sync-link-to-meilisearch")
      .map(({ payload }) => (payload as { externalRef: string }).externalRef),
  ),
);

const withLayer = <A, E>(effect: Effect.Effect<A, E, Layer.Layer.Success<typeof TestLayer>>) =>
  effect.pipe(Effect.provide(TestLayer), Effect.withConfigProvider(MockConfigProvider));

describe("circle bookmark references", () => {
  it.effect("binds a saved web page to its workspace record and a bookmark occurrence", () =>
    withLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const href = "https://example.com/docs";
        const id = yield* addBookmark(href);
        const ref = expectedRef(href);

        const resource = yield* db.connectorResource.findUnique({
          where: {
            organizationId_externalRef: { organizationId: REINTERSECT_ORG_ID, externalRef: ref },
          },
        });

        expect(resource?.provider).toBe("Web");
        expect(yield* occurrencesOf(id)).toEqual([
          expect.objectContaining({
            organizationId: REINTERSECT_ORG_ID,
            provider: "Web",
            externalRef: ref,
            sourceKind: "bookmark",
            teamBookmarkId: id,
            authorMemberId: BRUNO_MEMBER_ID,
            form: "bookmark",
            position: 0,
          }),
        ]);
        expect(yield* linkSyncRefs).toEqual([ref]);
      }),
    ),
  );

  it.effect("moves the occurrence when the href changes and drops it on removal", () =>
    withLayer(
      Effect.gen(function* () {
        const before = "https://example.com/old";
        const after = "https://example.com/new";
        const id = yield* addBookmark(before);

        yield* runMutator(teamBookmarkServerMutators.update, {
          args: { id, name: "Docs", href: after, emoji: null },
          ctx,
        });

        expect((yield* occurrencesOf(id)).map(({ externalRef }) => externalRef)).toEqual([
          expectedRef(after),
        ]);

        yield* runMutator(teamBookmarkServerMutators.remove, { args: { id }, ctx });

        expect(yield* occurrencesOf(id)).toEqual([]);
        expect(yield* linkSyncRefs).toEqual([
          expectedRef(before),
          expectedRef(after),
          expectedRef(before),
          expectedRef(after),
        ]);
      }),
    ),
  );

  it.effect("leaves folders and Reintersect app links unbound", () =>
    withLayer(
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const folder = yield* addBookmark(null, "folder");
        const app = yield* addBookmark(new URL("/settings", appUrl).href);

        expect(yield* occurrencesOf(folder)).toEqual([]);
        expect(yield* occurrencesOf(app)).toEqual([]);
        expect(yield* db.connectorResource.count({ where: { provider: "Web" } })).toBe(0);
      }),
    ),
  );

  it.effect("binds a GitHub pull request as a saved web page", () =>
    withLayer(
      Effect.gen(function* () {
        const href = "https://github.com/reintersect/reintersect/pull/42";
        const id = yield* addBookmark(href);

        expect(yield* occurrencesOf(id)).toEqual([
          expect.objectContaining({ provider: "Web", externalRef: expectedRef(href) }),
        ]);
      }),
    ),
  );
});
