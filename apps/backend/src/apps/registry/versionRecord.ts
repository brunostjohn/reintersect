import type { ReintersectAppManifest, ReintersectAppManifestEncoded } from "@reintersect/api/apps";
import type { AppVersionAuthor, AppVersionBundle, PublishedAppVersion } from "./types";
import { PrismaService } from "@reintersect/database";
import { appAccessDigest, generateAppDomainToken } from "@reintersect/effect/services";
import { Array, Clock, Effect, Option } from "effect";

export const VERSION_SELECT = {
  id: true,
  appId: true,
  number: true,
  status: true,
  manifestHash: true,
  bundleSha: true,
  createdAt: true,
} as const;

interface InsertAppVersionOptions {
  readonly appId: string;
  readonly status: PublishedAppVersion["status"];
  readonly encoded: ReintersectAppManifestEncoded;
  readonly manifestHash: string;
  readonly grants: ReadonlyArray<string>;
  readonly author: AppVersionAuthor;
  readonly bundle?: AppVersionBundle;
}

interface ApplyManifestOptions {
  readonly appId: string;
  readonly manifest: ReintersectAppManifest;
}

const authorFields = (author: AppVersionAuthor) =>
  author.kind === "githubOidc"
    ? {
        createdVia: "GithubOidc" as const,
        githubRepository: author.repository,
        githubRef: author.ref,
        githubSha: author.sha,
      }
    : { createdVia: "Member" as const, createdByMemberId: author.memberId };

export const versionOf = ({
  id,
  appId,
  number,
  status,
  manifestHash,
  bundleSha,
  createdAt,
}: PublishedAppVersion) => ({ id, appId, number, status, manifestHash, bundleSha, createdAt });

export const insertAppVersion = Effect.fn("apps.insertVersion")(function* ({
  appId,
  status,
  encoded,
  manifestHash,
  grants,
  author,
  bundle,
}: InsertAppVersionOptions) {
  const db = yield* PrismaService;

  const highest = yield* db.appVersion.aggregate({ where: { appId }, _max: { number: true } });
  const now = new Date(yield* Clock.currentTimeMillis);
  const published = status === "Published";

  yield* Effect.when(
    db.appVersion.updateMany({
      where: { appId, status: "Published" },
      data: { status: "Superseded" },
    }),
    () => published,
  );

  return yield* db.appVersion.create({
    data: {
      appId,
      number: (highest._max.number ?? 0) + 1,
      manifest: encoded,
      manifestHash,
      accessDigest: appAccessDigest(grants),
      bundleSha: bundle?.sha ?? null,
      compatDate: bundle?.compatDate ?? null,
      status,
      publishedAt: published ? now : null,
      ...authorFields(author),
    },
    select: VERSION_SELECT,
  });
});

export const applyManifestToApp = Effect.fn("apps.applyManifest")(function* ({
  appId,
  manifest,
}: ApplyManifestOptions) {
  const db = yield* PrismaService;

  const current = yield* db.app.findUnique({ where: { id: appId }, select: { iconAssetId: true } });
  const iconChange = Option.map(
    Option.filter(Option.fromNullable(manifest.icon), (icon) => icon !== current?.iconAssetId),
    (iconAssetId) => ({
      appId,
      iconAssetId,
      previousImageKey: current?.iconAssetId ?? undefined,
    }),
  );

  yield* db.app.update({
    where: { id: appId },
    data: {
      name: manifest.name,
      description: manifest.description ?? null,
      endpointUrl: manifest.endpoint?.url ?? null,
      iconSetInCode: manifest.icon !== undefined,
      ...Option.match(iconChange, {
        onNone: () => ({}),
        onSome: ({ iconAssetId }) => ({ iconAssetId, iconTransformedAt: null }),
      }),
    },
    select: { id: true },
  });

  return iconChange;
});

export const ensureManifestDomains = Effect.fn("apps.ensureManifestDomains")(function* ({
  appId,
  manifest,
}: ApplyManifestOptions) {
  const db = yield* PrismaService;

  const tokens = yield* Effect.forEach(manifest.domains, () => generateAppDomainToken);
  const created = yield* db.appDomain.createManyAndReturn({
    data: Array.zipWith(manifest.domains, tokens, (domain, token) => ({
      appId,
      domain,
      method: "DnsTxt" as const,
      token,
    })),
    skipDuplicates: true,
    select: { id: true },
  });

  return Array.map(created, ({ id }) => id);
});
