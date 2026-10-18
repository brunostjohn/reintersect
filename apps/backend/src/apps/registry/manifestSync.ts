import type {
  ReintersectAppDeveloperPrincipal,
  ReintersectAppManifest,
  ReintersectAppManifestInvalidReason,
} from "@reintersect/api/apps";
import type { AppReleaseTarget, AppVersionPublication, PublishableApp } from "./types";
import {
  CurrentReintersectAppDeveloper,
  isReservedAppName,
  publicSuffixList,
  ReintersectAppDeployTargetForbiddenError,
  ReintersectAppManifestInvalidError,
  ReintersectAppNotFoundError,
  reintersectAppEgressHostOf,
  validateReintersectAppManifest,
} from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { appRuntimeSettings, isReservedAppDomain } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option } from "effect";
import { rememberAgentDeploy } from "#apps/builder/previews";
import { reintersectApiErrorFields } from "#public/errors";
import { isWorkspaceManager } from "./access";
import { isAppCodeIconKeyOf } from "./codeIconKey";
import { releaseManifestFor } from "./devManifest";
import { HOSTING_TO_WIRE } from "./dto";
import { publishAppVersion } from "./publish";

interface SyncAppManifestOptions {
  readonly appId: string;
  readonly manifest: ReintersectAppManifest;
  readonly target: AppReleaseTarget;
}

interface CheckAppManifestOptions {
  readonly app: PublishableApp;
  readonly manifest: ReintersectAppManifest;
  readonly target: AppReleaseTarget;
  readonly bundled: boolean;
}

interface McpHostOptions {
  readonly app: PublishableApp;
  readonly url: string;
}

interface AuthorizeDeveloperOptions {
  readonly app: PublishableApp;
  readonly developer: ReintersectAppDeveloperPrincipal;
  readonly notFound: ReintersectAppNotFoundError;
}

const PUBLISHABLE_APP_SELECT = {
  id: true,
  slug: true,
  organizationId: true,
  hosting: true,
  ownerMemberId: true,
} as const;

const STATUS_TO_WIRE = {
  Preview: "preview",
  Published: "published",
  Superseded: "superseded",
} as const;

const unavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("App storage is temporarily unavailable."),
  );

export const manifestInvalid = (
  reason: ReintersectAppManifestInvalidReason,
  message: string,
  path: ReadonlyArray<string | number>,
) =>
  new ReintersectAppManifestInvalidError({ ...reintersectApiErrorFields(message, path), reason });

const domainFinding = (domain: string, index: number) =>
  Option.firstSomeOf([
    Option.liftPredicate(
      manifestInvalid("public-suffix-host", `"${domain}" is a public suffix`, ["domains", index]),
      () => publicSuffixList.isPublicSuffix(domain),
    ),
    Option.liftPredicate(
      manifestInvalid("reserved-domain", `"${domain}" belongs to Reintersect`, ["domains", index]),
      () => isReservedAppDomain(domain),
    ),
  ]);

const coversHost = (domain: string, host: string) => host === domain || host.endsWith(`.${domain}`);

const egressHostFinding = (host: string, index: number) =>
  Option.liftPredicate(
    manifestInvalid("reserved-domain", `Outbound host "${host}" belongs to Reintersect`, [
      "egressHosts",
      index,
    ]),
    () => isReservedAppDomain(reintersectAppEgressHostOf(host).replace(/^\*\./u, "")),
  );

const manifestFinding = ({ app, manifest, target, bundled }: CheckAppManifestOptions) =>
  Option.firstSomeOf([
    Option.liftPredicate(
      manifestInvalid("slug-mismatch", `The manifest slug must be "${app.slug}"`, ["slug"]),
      () => manifest.slug !== app.slug,
    ),
    Option.liftPredicate(
      manifestInvalid("reserved-name", `The app name "${manifest.name}" is reserved`, ["name"]),
      () => isReservedAppName(manifest.name),
    ),
    Option.liftPredicate(
      manifestInvalid(
        "hosting-mismatch",
        `This app is hosted as "${HOSTING_TO_WIRE[app.hosting]}"`,
        ["hosting"],
      ),
      () => manifest.hosting !== HOSTING_TO_WIRE[app.hosting],
    ),
    Option.liftPredicate(
      manifestInvalid("hosting-mismatch", "Self-hosted apps sync their manifest without a bundle", [
        "hosting",
      ]),
      () => bundled && app.hosting !== "Hosted",
    ),
    Option.liftPredicate(
      manifestInvalid(
        "hosting-mismatch",
        "Apps hosted by Reintersect publish production versions with a bundle upload",
        ["hosting"],
      ),
      () => !bundled && app.hosting === "Hosted" && target === "production",
    ),
    Option.liftPredicate(
      manifestInvalid(
        "icon-unknown",
        "The icon isn't one uploaded for this app. Deploy with reintersect deploy, which uploads the icon file first.",
        ["icon"],
      ),
      () => manifest.icon !== undefined && !isAppCodeIconKeyOf(app.id)(manifest.icon),
    ),
    Array.findFirst(manifest.domains, domainFinding),
    Array.findFirst(manifest.egressHosts, egressHostFinding),
  ]);

export const requireOwnedMcpHost = Effect.fn("apps.requireOwnedMcpHost")(function* ({
  app,
  url,
}: McpHostOptions) {
  const db = yield* PrismaService;
  const settings = yield* appRuntimeSettings;

  const host = new URL(url).hostname;
  const owner = yield* db.app
    .findUnique({
      where: { id: app.id },
      select: {
        distribution: true,
        domains: { where: { verifiedAt: { not: null } }, select: { domain: true } },
      },
    })
    .pipe(Effect.mapError(unavailable), Effect.map(Option.fromNullable));
  const owned = Option.exists(
    owner,
    ({ distribution, domains }) =>
      distribution === "Private" ||
      (app.hosting === "Hosted" && host === `${app.slug}.${settings.root}`) ||
      Array.some(domains, ({ domain }) => coversHost(domain, host)),
  );

  yield* Effect.when(
    Effect.fail(
      manifestInvalid(
        "mcp-host-unverified",
        `The MCP server host "${host}" isn't verified for this app. Verify a domain that covers it, or serve MCP from the app's own host.`,
        ["mcp", "url"],
      ),
    ),
    () => !owned,
  );
});

export const checkAppManifest = Effect.fn("apps.checkManifest")(function* (
  options: CheckAppManifestOptions,
) {
  yield* Option.match(manifestFinding(options), { onNone: () => Effect.void, onSome: Effect.fail });
  yield* validateReintersectAppManifest(options.manifest, { publicSuffixes: publicSuffixList });
  yield* Option.match(Option.fromNullable(options.manifest.mcp), {
    onNone: () => Effect.void,
    onSome: ({ url }) => requireOwnedMcpHost({ app: options.app, url }),
  });
});

const authorizeDeveloper = Effect.fn("apps.authorizeDeveloper")(function* ({
  app,
  developer,
  notFound,
}: AuthorizeDeveloperOptions) {
  const db = yield* PrismaService;

  if (developer.kind === "deploy") {
    if (developer.appId !== app.id) return yield* notFound;

    return {
      kind: "githubOidc" as const,
      repository: developer.repository,
      ref: developer.ref,
      sha: developer.sha,
    };
  }

  const author = {
    kind: "member" as const,
    memberId: developer.memberId,
    userId: developer.userId,
  };

  if (developer.kind === "agent") {
    if (app.ownerMemberId !== developer.memberId) return yield* notFound;

    return { ...author, kind: "agentBuilder" as const };
  }

  if (app.ownerMemberId === developer.memberId) return author;

  const member = yield* db.member
    .findUnique({ where: { id: developer.memberId }, select: { role: true } })
    .pipe(Effect.mapError(unavailable));

  if (member === null || !isWorkspaceManager(member)) return yield* notFound;

  return author;
});

export const loadDeveloperApp = Effect.fn("apps.loadDeveloperApp")(function* (appId: string) {
  const db = yield* PrismaService;
  const developer = yield* CurrentReintersectAppDeveloper;

  const notFound = new ReintersectAppNotFoundError({
    ...reintersectApiErrorFields("The app was not found.", ["appId"]),
    appId,
  });
  const app = yield* db.app
    .findFirst({
      where: { id: appId, organizationId: developer.workspaceId, archivedAt: null },
      select: PUBLISHABLE_APP_SELECT,
    })
    .pipe(
      Effect.mapError(unavailable),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(notFound)),
    );
  const author = yield* authorizeDeveloper({ app, developer, notFound });

  return { app, author };
});

export const requireDeveloperTarget = Effect.fn("apps.requireDeveloperTarget")(function* (
  target: AppReleaseTarget,
) {
  const developer = yield* CurrentReintersectAppDeveloper;

  if (developer.kind === "deploy" && developer.previewOnly && target === "production") {
    return yield* new ReintersectAppDeployTargetForbiddenError(
      reintersectApiErrorFields("This deploy token can only change previews.", ["target"]),
    );
  }

  if (developer.kind === "agent" && target === "production") {
    return yield* new ReintersectAppDeployTargetForbiddenError(
      reintersectApiErrorFields(
        "Agent builds can only change previews. A workspace admin publishes to production.",
        ["target"],
      ),
    );
  }
});

const appPlaygroundUrl = (appId: string, versionId: string) =>
  Option.liftPredicate(`${appUrl}/dev/${appId}?version=${versionId}`, (url) =>
    url.startsWith("https://"),
  ).pipe(Option.getOrNull);

export const toWireAppVersion = ({ version, reconsentRequired }: AppVersionPublication) => {
  const preview = version.status === "Preview";

  return {
    id: version.id,
    appId: version.appId,
    number: version.number,
    status: STATUS_TO_WIRE[version.status],
    target: preview ? ("preview" as const) : ("production" as const),
    manifestHash: version.manifestHash,
    bundleSha: version.bundleSha,
    reconsentRequired,
    playgroundUrl: preview ? appPlaygroundUrl(version.appId, version.id) : null,
    createdAt: version.createdAt,
  };
};

export const syncAppManifest = Effect.fn("apps.syncManifest")(function* ({
  appId,
  manifest,
  target,
}: SyncAppManifestOptions) {
  const { app, author } = yield* loadDeveloperApp(appId);
  const released = yield* releaseManifestFor({ app, manifest });

  yield* requireDeveloperTarget(target);
  yield* checkAppManifest({ app, manifest: released, target, bundled: false });

  const publication = yield* publishAppVersion({ app, manifest: released, target, author }).pipe(
    Effect.mapError(unavailable),
  );

  yield* rememberAgentDeploy(publication);

  return toWireAppVersion(publication);
});
