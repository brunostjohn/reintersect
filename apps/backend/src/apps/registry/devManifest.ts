import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { PublishableApp } from "./types";
import { CurrentReintersectAppDeveloper } from "@reintersect/api/apps";
import { appRuntimeSettings } from "@reintersect/effect/services";
import { Effect, Option, pipe } from "effect";

interface DevManifestOptions {
  readonly manifest: ReintersectAppManifest;
  readonly slug: string;
  readonly runtimeRoot: string;
}

interface ReleaseManifestOptions {
  readonly app: Pick<PublishableApp, "slug" | "ownerMemberId">;
  readonly manifest: ReintersectAppManifest;
}

export const DEV_SLUG_SUFFIX_BYTES = 3;

const DEV_SLUG_SUFFIX_LENGTH = DEV_SLUG_SUFFIX_BYTES * 2;

const APP_SLUG_MAX_LENGTH = 32;

export const devAppSlugBase = (slug: string) =>
  pipe(
    slug.slice(0, APP_SLUG_MAX_LENGTH - DEV_SLUG_SUFFIX_LENGTH - 1).replace(/^-+|-+$/gu, ""),
    Option.liftPredicate((trimmed) => trimmed.length > 0),
    Option.getOrElse(() => "app"),
  );

export const isDevAppSlugOf = (base: string) => (slug: string) =>
  slug.startsWith(`${base}-`) &&
  /^[0-9a-f]+$/u.test(slug.slice(base.length + 1)) &&
  slug.length === base.length + 1 + DEV_SLUG_SUFFIX_LENGTH;

export const devManifestOf = ({ manifest, slug, runtimeRoot }: DevManifestOptions) => {
  const baseOrigin = `https://${manifest.slug}.${runtimeRoot}`;
  const devMcp = Option.filter(
    Option.fromNullable(manifest.mcp),
    ({ url }) =>
      manifest.hosting === "reintersect" &&
      (url === baseOrigin || url.startsWith(`${baseOrigin}/`)),
  );

  return {
    ...manifest,
    slug,
    ...Option.match(devMcp, {
      onNone: () => ({}),
      onSome: (mcp) => ({
        mcp: { ...mcp, url: `https://${slug}.${runtimeRoot}${mcp.url.slice(baseOrigin.length)}` },
      }),
    }),
  };
};

export const releaseManifestFor = Effect.fn("apps.releaseManifest")(function* ({
  app,
  manifest,
}: ReleaseManifestOptions) {
  const developer = yield* CurrentReintersectAppDeveloper;
  const settings = yield* appRuntimeSettings;

  const ownDevApp =
    developer.kind !== "deploy" &&
    app.ownerMemberId === developer.memberId &&
    isDevAppSlugOf(devAppSlugBase(manifest.slug))(app.slug);

  return ownDevApp
    ? devManifestOf({ manifest, slug: app.slug, runtimeRoot: settings.root })
    : manifest;
});
