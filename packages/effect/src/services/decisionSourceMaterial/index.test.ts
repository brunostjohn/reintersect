import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { GithubReferences } from "#services/githubReferences/index";
import { GranolaReferences } from "#services/granolaReferences/index";
import { LinearIssues } from "#services/linearIssues/index";
import {
  DecisionSourceMaterial,
  SourceMaterialUnavailable,
  SourceMaterialUnsupported,
} from "./index";

const WEB_TARGET = {
  provider: "web",
  kind: "page",
  identifier: "https://example.com/",
  url: "https://example.com/",
} as const;

const WEB_PAGE = {
  status: "Ready",
  failure: null,
  author: "Page author",
  publishedAt: new Date("2026-09-28T12:00:00.000Z"),
  content: {
    version: 3,
    text: "  Original page text.\n\nKeep this exact spacing.  ",
    truncated: false,
    summaryText: "Generated summary must not become evidence.",
  },
};

type WebLookup = Parameters<PrismaService["connectorResource"]["findUnique"]>[0];

const webPrisma = (page: unknown = WEB_PAGE, goneAt: Date | null = null) =>
  Layer.succeed(PrismaService, {
    connectorResource: {
      findUnique: ({ where, select }: WebLookup) => {
        expect(where.provider).toBe("Web");
        expect(select).toEqual({
          goneAt: true,
          webPage: {
            select: {
              status: true,
              failure: true,
              author: true,
              publishedAt: true,
              content: { select: { text: true, version: true, truncated: true } },
            },
          },
        });

        return Effect.succeed(
          where.organizationId_externalRef?.organizationId === "org_1" &&
            where.organizationId_externalRef.externalRef === `web:${WEB_TARGET.identifier}`
            ? { webPage: page, goneAt }
            : null,
        );
      },
    },
  } as never);

const material = (partId: string) => ({
  parts: [
    {
      partId,
      kind: "body" as const,
      author: null,
      bot: false,
      url: null,
      text: partId,
      createdAt: null,
    },
  ],
  omittedKinds: [],
});

const fixture = Layer.mergeAll(
  Layer.succeed(
    GithubReferences,
    GithubReferences.make({
      resolve: () => Effect.die("Unexpected GitHub lookup"),
      readMaterial: ({ target }) => Effect.succeed(material(`github:${target.kind}`)),
      search: () => Effect.die("Unexpected GitHub search"),
    }),
  ),
  Layer.succeed(
    LinearIssues,
    LinearIssues.make({
      resolve: () => Effect.die("Unexpected Linear lookup"),
      resolveProject: () => Effect.die("Unexpected project lookup"),
      resolveCycle: () => Effect.die("Unexpected cycle lookup"),
      readIssueMaterial: ({ identifier }) => Effect.succeed(material(`linear:${identifier}`)),
      search: () => Effect.die("Unexpected search"),
    }),
  ),
  Layer.succeed(
    GranolaReferences,
    GranolaReferences.make({
      resolve: () => Effect.die("Unexpected Granola lookup"),
      readNoteMaterial: ({ target }) =>
        Effect.succeed({
          ...material(`granola:${target.identifier}`),
          canonicalLink: {
            provider: "Granola" as const,
            externalRef: `granola:note:${target.identifier}`,
            url: target.url,
          },
        }),
    }),
  ),
);

const read = (target: Parameters<DecisionSourceMaterial["read"]>[0]["target"], orgId = "org_1") =>
  Effect.flatMap(DecisionSourceMaterial, (service) => service.read({ orgId, target })).pipe(
    Effect.provide(DecisionSourceMaterial.Default.pipe(Layer.provide(fixture))),
  );

describe("DecisionSourceMaterial", () => {
  it.effect("routes each provider to its owning service", () =>
    Effect.gen(function* () {
      const linear = yield* read({ provider: "linear", identifier: "REI-1" }).pipe(
        Effect.provide(webPrisma()),
      );
      const github = yield* read({
        provider: "github",
        kind: "issue",
        owner: "acme",
        repo: "repo",
        identifier: "acme/repo#1",
        number: 1,
        url: "https://github.com/acme/repo/issues/1",
      }).pipe(Effect.provide(webPrisma()));
      const granola = yield* read({
        provider: "granola",
        kind: "note",
        identifier: "not_1d3tmYTlCICgjy",
        url: "https://notes.granola.ai/p/not_1d3tmYTlCICgjy",
      }).pipe(Effect.provide(webPrisma()));

      expect(linear.parts[0]?.partId).toBe("linear:REI-1");
      expect(github.parts[0]?.partId).toBe("github:issue");
      expect(granola.parts[0]?.partId).toBe("granola:not_1d3tmYTlCICgjy");
    }),
  );

  it.effect("reads exact stored page text through the scoped workspace link", () =>
    Effect.gen(function* () {
      const result = yield* read(WEB_TARGET).pipe(Effect.provide(webPrisma()));

      expect(result).toEqual({
        parts: [
          {
            partId: "body:v3",
            kind: "body",
            author: "Page author",
            bot: false,
            url: WEB_TARGET.url,
            text: WEB_PAGE.content.text,
            truncated: false,
            createdAt: WEB_PAGE.publishedAt.toISOString(),
          },
        ],
        omittedKinds: [],
      });
    }),
  );

  it.effect("cannot read another workspace's link or an unlinked page URL", () =>
    Effect.gen(function* () {
      const foreign = yield* read(WEB_TARGET, "org_2").pipe(
        Effect.provide(webPrisma()),
        Effect.exit,
      );
      const missing = yield* read({
        ...WEB_TARGET,
        identifier: "https://example.com/missing",
        url: "https://example.com/missing",
      }).pipe(Effect.provide(webPrisma()), Effect.exit);

      expect(foreign).toStrictEqual(
        Exit.fail(new SourceMaterialUnavailable({ reason: "pending" })),
      );
      expect(missing).toStrictEqual(
        Exit.fail(new SourceMaterialUnavailable({ reason: "pending" })),
      );
    }),
  );

  it.effect("preserves source truncation", () =>
    Effect.gen(function* () {
      const result = yield* read(WEB_TARGET).pipe(
        Effect.provide(
          webPrisma({
            ...WEB_PAGE,
            content: { ...WEB_PAGE.content, truncated: true },
          }),
        ),
      );

      expect(result.parts[0]).toMatchObject({ text: WEB_PAGE.content.text, truncated: true });
    }),
  );

  it.effect("reports pending, failed, gone, and empty pages without material", () =>
    Effect.gen(function* () {
      const gone = yield* read(WEB_TARGET).pipe(
        Effect.provide(webPrisma(WEB_PAGE, WEB_PAGE.publishedAt)),
        Effect.exit,
      );

      expect(gone).toStrictEqual(Exit.fail(new SourceMaterialUnavailable({ reason: "gone" })));

      const cases = [
        { page: null, reason: "pending" },
        { page: { ...WEB_PAGE, status: "Pending" }, reason: "pending" },
        { page: { ...WEB_PAGE, status: "Failed", failure: "timeout" }, reason: "provider_error" },
        { page: { ...WEB_PAGE, status: "Failed", failure: "not_found" }, reason: "gone" },
        { page: { ...WEB_PAGE, content: null }, reason: "empty" },
        { page: { ...WEB_PAGE, content: { ...WEB_PAGE.content, text: " \n " } }, reason: "empty" },
      ] as const;

      yield* Effect.forEach(cases, ({ page, reason }) =>
        Effect.gen(function* () {
          const exit = yield* read(WEB_TARGET).pipe(Effect.provide(webPrisma(page)), Effect.exit);

          expect(exit).toStrictEqual(Exit.fail(new SourceMaterialUnavailable({ reason })));
        }),
      );
    }),
  );

  it.effect("declines Linear projects and cycles as unsupported material", () =>
    Effect.gen(function* () {
      const exit = yield* read({
        provider: "linear",
        kind: "project",
        id: "9f2a1c",
        identifier: "mobile-reliability-9f2a1c",
        url: "https://linear.app/acme/project/mobile-reliability-9f2a1c",
      }).pipe(Effect.provide(webPrisma()), Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(new SourceMaterialUnsupported({ provider: "linear", kind: "project" })),
      );
    }),
  );

  it.effect("declines app references as unsupported material", () =>
    Effect.gen(function* () {
      const exit = yield* read({
        provider: "integration",
        appId: "cm8x2k1v40000abcd1234efgh",
        kind: "deployment",
        externalId: "dpl_9fJ2kQ",
        identifier: "cm8x2k1v40000abcd1234efgh:deployment:dpl_9fJ2kQ",
        url: "https://vercel.com/acme/web/dpl_9fJ2kQ",
      }).pipe(Effect.provide(webPrisma()), Effect.exit);

      expect(exit).toStrictEqual(
        Exit.fail(new SourceMaterialUnsupported({ provider: "integration", kind: "deployment" })),
      );
    }),
  );
});
