import type { GithubInstallStatus } from "#schema/integrations";
import type { ReconcileGithubInstallationOptions } from "#services/integrations/context";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Config, Effect, Option, Predicate } from "effect";
import { IntegrationMisconfiguredCause, IntegrationProviderError } from "#errors/index";
import { readGithubInstallationState } from "#schema/integrations";
import { GithubAdapter } from "#services/integrations/adapters/github/adapter";
import {
  GITHUB_APP_SLUG_KEY,
  GITHUB_APPS_BASE,
} from "#services/integrations/adapters/github/constants";
import { readGithubInstallationIds } from "#services/integrations/githubInstallation";
import { resolveCredentials } from "#services/integrations/resolveCredentials";
import { dbFailure } from "#services/integrations/utils";

const statusOf = (
  installationIds: ReadonlyArray<string>,
  requestedAt: string | null,
): GithubInstallStatus => {
  if (Array.isNonEmptyReadonlyArray(installationIds)) return "installed";

  return requestedAt === null ? "missing" : "requested";
};

const recordedRequestedAt = (metadata: unknown) =>
  Option.getOrNull(
    Option.map(readGithubInstallationState(metadata), ({ requestedAt }) => requestedAt),
  );

const persistedStatus = (metadata: unknown): GithubInstallStatus =>
  Option.match(readGithubInstallationState(metadata), {
    onNone: () => "unknown",
    onSome: ({ installationIds, requestedAt }) => statusOf(installationIds, requestedAt),
  });

interface NextRequestedAtOptions {
  readonly installationIds: ReadonlyArray<string>;
  readonly requested: boolean;
  readonly metadata: unknown;
  readonly now: number;
}

const nextRequestedAt = ({ installationIds, requested, metadata, now }: NextRequestedAtOptions) => {
  if (Array.isNonEmptyReadonlyArray(installationIds)) return null;
  if (requested) return new Date(now).toISOString();

  return recordedRequestedAt(metadata);
};

export const reconcileGithubInstallation = Effect.fn("integrations.github.reconcileInstallation")(
  function* ({ memberId, requested }: ReconcileGithubInstallationOptions) {
    const db = yield* PrismaService;

    const appSlug = yield* Config.string(GITHUB_APP_SLUG_KEY).pipe(
      Effect.mapError(
        (e) =>
          new IntegrationProviderError({
            cause: new IntegrationMisconfiguredCause({ originalError: Option.some(e) }),
          }),
      ),
    );

    const installUrl = `${GITHUB_APPS_BASE}/${appSlug}/installations/new`;

    const connection = yield* resolveCredentials({
      memberId,
      provider: "Github",
      adapter: GithubAdapter,
    });

    if (Option.isNone(connection)) return { status: "unknown" as const, installUrl };

    const { connectionId, metadata, specifics } = connection.value;

    const installationIds = yield* readGithubInstallationIds(specifics.accessToken).pipe(
      Effect.tapError((error) =>
        Effect.logWarning("Could not verify GitHub installations", { error }),
      ),
      Effect.option,
    );

    if (Option.isNone(installationIds)) {
      return { status: persistedStatus(metadata), installUrl };
    }

    const now = yield* Clock.currentTimeMillis;
    const requestedAt = nextRequestedAt({
      installationIds: installationIds.value,
      requested,
      metadata,
      now,
    });

    yield* db.integrationConnection
      .update({
        where: { id: connectionId },
        data: {
          metadata: {
            ...(Predicate.isRecord(metadata) ? metadata : {}),
            github: { installationIds: installationIds.value, requestedAt },
          },
        },
      })
      .pipe(Effect.mapError(dbFailure));

    return { status: statusOf(installationIds.value, requestedAt), installUrl };
  },
);
