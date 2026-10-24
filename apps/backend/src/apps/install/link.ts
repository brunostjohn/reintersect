import type { Prisma } from "@reintersect/database/generatedClient";
import type { AppInstallLink } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { dbFailure } from "#apps/registry/access";
import { AppNotFoundError } from "#apps/registry/errors";
import { AppInstallLinkInvalidError } from "./errors";

interface LinkTarget {
  readonly clientId: string;
  readonly redirectUri: string;
}

const PKCE_METHOD = "S256";
const CODE_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const LINKED_APP_SELECT = {
  id: true,
  slug: true,
  name: true,
  description: true,
  iconAssetId: true,
  hosting: true,
  distribution: true,
  organizationId: true,
  ownerMemberId: true,
  redirectUris: true,
  archivedAt: true,
  organization: { select: { name: true } },
} as const;

const findLiveApp = Effect.fn("apps.install.findLiveApp")(function* (
  where: Prisma.AppWhereUniqueInput,
) {
  const db = yield* PrismaService;

  return yield* db.app
    .findUnique({ where: { ...where, system: false }, select: LINKED_APP_SELECT })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the app")),
      Effect.map(Option.fromNullable),
      Effect.map(Option.filter(({ archivedAt }) => archivedAt === null)),
    );
});

export const loadAppToInstall = Effect.fn("apps.install.loadAppToInstall")(function* (
  appId: string,
) {
  const app = yield* findLiveApp({ id: appId });

  if (Option.isNone(app)) return yield* new AppNotFoundError({ appId });

  return app.value;
});

export const loadLinkedApp = Effect.fn("apps.install.loadLinkedApp")(function* ({
  clientId,
  redirectUri,
}: LinkTarget) {
  const app = yield* findLiveApp({ clientId });

  if (Option.isNone(app)) {
    return yield* new AppInstallLinkInvalidError({ reason: "unknown-client" });
  }

  if (!Array.contains(app.value.redirectUris, redirectUri)) {
    return yield* new AppInstallLinkInvalidError({ reason: "redirect-uri-mismatch" });
  }

  return app.value;
});

export const validateInstallLink = Effect.fn("apps.install.validateLink")(function* (
  link: AppInstallLink,
) {
  const app = yield* loadLinkedApp(link);

  if (link.codeChallengeMethod !== PKCE_METHOD) {
    return yield* new AppInstallLinkInvalidError({ reason: "unsupported-challenge-method" });
  }

  if (!CODE_CHALLENGE_PATTERN.test(link.codeChallenge)) {
    return yield* new AppInstallLinkInvalidError({ reason: "invalid-challenge" });
  }

  return app;
});

export const redirectUrlWith = (
  redirectUri: string,
  params: ReadonlyArray<readonly [string, string]>,
) => {
  const url = new URL(redirectUri);

  Array.forEach(params, ([key, value]) => url.searchParams.append(key, value));

  return url.toString();
};

export const stateParam = (state: string | undefined) =>
  state === undefined || state.length === 0 ? [] : [["state", state] as const];
