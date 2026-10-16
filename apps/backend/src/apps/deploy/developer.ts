import { ReintersectAppTokenInvalidError } from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { Effect, Either, type Redacted } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { readAppDeployToken } from "./deployTokens";
import { deployAccessOf } from "./trust";

const deployTokenInvalid = (message: string) =>
  new ReintersectAppTokenInvalidError(reintersectApiErrorFields(message));

const deployUnavailable = () =>
  new ReintersectApiServiceUnavailableError(
    reintersectApiErrorFields("Deploy authentication is temporarily unavailable."),
  );

export const authenticateAppDeployToken = Effect.fn("apps.deploy.authenticate")(function* (
  token: Redacted.Redacted,
) {
  const db = yield* PrismaService;

  const stored = yield* readAppDeployToken(token).pipe(
    Effect.catchTag("RedisError", () => Effect.fail(deployUnavailable())),
  );
  const grant = yield* Either.fromOption(stored, () =>
    deployTokenInvalid("The deploy token is invalid or expired."),
  );
  const trusts = yield* db.appGithubTrust
    .findMany({
      where: {
        appId: grant.appId,
        repositoryId: grant.repositoryId,
        app: { organizationId: grant.workspaceId, archivedAt: null },
      },
      select: { ref: true, environment: true, defaultBranch: true },
    })
    .pipe(Effect.mapError(deployUnavailable));
  const { previewOnly } = yield* Either.fromOption(deployAccessOf(grant, trusts), () =>
    deployTokenInvalid("The repository is no longer trusted to deploy this app."),
  );

  yield* Effect.annotateCurrentSpan({
    "app.id": grant.appId,
    "github.repository": grant.repository,
    "app.deploy.preview_only": previewOnly,
  });

  return {
    kind: "deploy" as const,
    appId: grant.appId,
    workspaceId: grant.workspaceId,
    repository: grant.repository,
    ref: grant.ref,
    sha: grant.sha,
    previewOnly,
  };
});
