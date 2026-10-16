import type { ReintersectAppManifest } from "@reintersect/api/apps";
import { randomBytes } from "node:crypto";
import { isReservedAppSlug } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { AnalyticsService, type AppCreatedVia } from "@reintersect/effect/services";
import { Array, Effect, Option, Predicate, pipe } from "effect";
import { dbFailure } from "./access";
import { newAppCredentials } from "./credentials";
import { HOSTING_FROM_WIRE, HOSTING_TO_WIRE } from "./dto";
import { AppSlugUnavailableError } from "./errors";
import { manifestInvalid } from "./manifestSync";

export interface DevAppOwner {
  readonly memberId: string;
  readonly userId: string;
  readonly workspaceId: string;
}

interface FindOrCreateDevAppOptions {
  readonly owner: DevAppOwner;
  readonly manifest: ReintersectAppManifest;
  readonly createdVia: AppCreatedVia;
}

interface CreateDevAppOptions {
  readonly owner: DevAppOwner;
  readonly base: string;
  readonly manifest: ReintersectAppManifest;
}

interface DevApp {
  readonly id: string;
  readonly hosting: keyof typeof HOSTING_TO_WIRE;
}

const DEV_SLUG_SUFFIX_BYTES = 3;

const DEV_SLUG_SUFFIX_LENGTH = DEV_SLUG_SUFFIX_BYTES * 2;

const DEV_SLUG_CREATE_RETRIES = 2;

const APP_SLUG_MAX_LENGTH = 32;

const DEV_APP_SELECT = {
  id: true,
  slug: true,
  name: true,
  clientId: true,
  organizationId: true,
  hosting: true,
  ownerMemberId: true,
  archivedAt: true,
} as const;

export const devAppSlugBase = (slug: string) =>
  pipe(
    slug.slice(0, APP_SLUG_MAX_LENGTH - DEV_SLUG_SUFFIX_LENGTH - 1).replace(/^-+|-+$/gu, ""),
    Option.liftPredicate((trimmed) => trimmed.length > 0),
    Option.getOrElse(() => "app"),
  );

const isDevAppSlugOf = (base: string) => (slug: string) =>
  slug.startsWith(`${base}-`) &&
  /^[0-9a-f]+$/u.test(slug.slice(base.length + 1)) &&
  slug.length === base.length + 1 + DEV_SLUG_SUFFIX_LENGTH;

const createDevApp = Effect.fn("apps.dev.create")(function* ({
  owner,
  base,
  manifest,
}: CreateDevAppOptions) {
  const db = yield* PrismaService;

  const slug = `${base}-${randomBytes(DEV_SLUG_SUFFIX_BYTES).toString("hex")}`;
  const holder = yield* db.app
    .findUnique({ where: { slug }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to check the app slug")));

  if (holder !== null) return yield* new AppSlugUnavailableError({ slug, reason: "taken" });

  const credentials = yield* newAppCredentials;

  return yield* db.app
    .create({
      data: {
        id: credentials.appId,
        slug,
        name: manifest.name,
        description: manifest.description ?? null,
        organizationId: owner.workspaceId,
        ownerMemberId: owner.memberId,
        hosting: HOSTING_FROM_WIRE[manifest.hosting],
        distribution: "Private",
        clientId: credentials.clientId,
        secret: credentials.secret,
      },
      select: DEV_APP_SELECT,
    })
    .pipe(Effect.mapError(dbFailure("Failed to create the app")));
});

const requireHostingChangeable = Effect.fn("apps.dev.requireHostingChangeable")(function* (
  app: DevApp,
) {
  const db = yield* PrismaService;

  const published = yield* db.appVersion
    .count({ where: { appId: app.id, status: "Published" } })
    .pipe(Effect.mapError(dbFailure("Failed to load the dev app versions")));
  const workspaceInstalls = yield* db.appInstall
    .count({ where: { appId: app.id, kind: "Workspace", status: { not: "Revoked" } } })
    .pipe(Effect.mapError(dbFailure("Failed to load the dev app installs")));

  if (published > 0 || workspaceInstalls > 0) {
    return yield* manifestInvalid(
      "hosting-mismatch",
      `This app is published and hosted as "${HOSTING_TO_WIRE[app.hosting]}"`,
      ["hosting"],
    );
  }
});

export const findOrCreateDevApp = Effect.fn("apps.dev.findOrCreate")(function* ({
  owner,
  manifest,
  createdVia,
}: FindOrCreateDevAppOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const base = devAppSlugBase(manifest.slug);

  if (isReservedAppSlug(base)) {
    return yield* manifestInvalid("reserved-name", `The app slug "${manifest.slug}" is reserved`, [
      "slug",
    ]);
  }

  const hosting = HOSTING_FROM_WIRE[manifest.hosting];
  const lockKey = `apps.dev:${owner.workspaceId}:${owner.memberId}:${base}`;
  const result = yield* db.$transaction(
    Effect.gen(function* () {
      yield* db
        .$queryRaw(
          Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0)) IS NULL AS acquired`,
        )
        .pipe(Effect.mapError(dbFailure("Failed to lock the dev app")));

      const candidates = yield* db.app
        .findMany({
          where: {
            organizationId: owner.workspaceId,
            ownerMemberId: owner.memberId,
            archivedAt: null,
            slug: { startsWith: `${base}-` },
          },
          select: DEV_APP_SELECT,
          orderBy: { createdAt: "asc" },
        })
        .pipe(Effect.mapError(dbFailure("Failed to load the dev app")));
      const found = Array.findFirst(candidates, ({ slug }) => isDevAppSlugOf(base)(slug));

      if (Option.isNone(found)) {
        const app = yield* createDevApp({ owner, base, manifest }).pipe(
          Effect.retry({
            times: DEV_SLUG_CREATE_RETRIES,
            while: Predicate.isTagged("AppSlugUnavailableError"),
          }),
        );

        return { app, created: true };
      }

      const existing = found.value;

      if (existing.hosting === hosting) return { app: existing, created: false };

      yield* requireHostingChangeable(existing);

      const updated = yield* db.app
        .update({ where: { id: existing.id }, data: { hosting }, select: DEV_APP_SELECT })
        .pipe(Effect.mapError(dbFailure("Failed to update the dev app")));

      return { app: updated, created: false };
    }),
  );

  yield* analytics
    .forSubject({ memberId: owner.memberId, orgId: owner.workspaceId, userId: owner.userId })
    .capture("app_created", {
      app_id: result.app.id,
      hosting: manifest.hosting,
      distribution: "private",
      created_via: createdVia,
    })
    .pipe(Effect.when(() => result.created));

  return result;
});
