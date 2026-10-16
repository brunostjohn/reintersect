import type { GithubOidcRejection } from "./errors";
import type { ExchangeGithubOidcTokenOptions } from "./types";
import {
  ReintersectAppOidcTokenInvalidError,
  ReintersectAppOidcUntrustedError,
} from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, Redacted } from "effect";
import {
  consumeTokenIssueBudget,
  DEPLOY_TOKENS_PER_REPOSITORY,
} from "#apps/install/tokenResponses";
import { reintersectApiErrorFields } from "#public/errors";
import { GITHUB_OIDC_AUDIENCE } from "./constants";
import { refreshTrustDefaultBranch } from "./defaultBranch";
import { issueAppDeployToken } from "./deployTokens";
import { GithubOidcVerifier } from "./githubOidc";
import { deployAccessOf, deploySubjectOf, needsDefaultBranch } from "./trust";

const REJECTION_MESSAGES: Record<GithubOidcRejection, string> = {
  Malformed: "The GitHub OIDC token is malformed.",
  UnsupportedAlgorithm: "The GitHub OIDC token must be signed with RS256.",
  UnknownKey: "The GitHub OIDC token was not signed by a current GitHub Actions key.",
  SignatureMismatch: "The GitHub OIDC token signature is invalid.",
  InvalidClaims: "The GitHub OIDC token is missing required claims.",
  IssuerMismatch: "The token was not issued by GitHub Actions.",
  AudienceMismatch: `Request the GitHub OIDC token with the audience "${GITHUB_OIDC_AUDIENCE}".`,
  Expired: "The GitHub OIDC token expired.",
  NotYetValid: "The GitHub OIDC token is not valid yet.",
};

const unavailable = (message: string) =>
  new ReintersectApiServiceUnavailableError(reintersectApiErrorFields(message));

export const exchangeGithubOidcToken = Effect.fn("apps.deploy.exchangeOidc")(function* ({
  appId,
  token,
}: ExchangeGithubOidcTokenOptions) {
  const db = yield* PrismaService;
  const verifier = yield* GithubOidcVerifier;

  const claims = yield* verifier.verify(token).pipe(
    Effect.catchTags({
      GithubOidcTokenRejectedError: ({ reason }) =>
        Effect.fail(
          new ReintersectAppOidcTokenInvalidError(
            reintersectApiErrorFields(REJECTION_MESSAGES[reason], ["token"]),
          ),
        ),
      GithubOidcJwksUnavailableError: () =>
        Effect.fail(unavailable("GitHub Actions signing keys are temporarily unavailable.")),
    }),
  );
  yield* consumeTokenIssueBudget({
    key: `deploy:${claims.repository_id}`,
    limit: DEPLOY_TOKENS_PER_REPOSITORY,
  });

  const subject = deploySubjectOf(claims);
  const untrusted = () =>
    new ReintersectAppOidcUntrustedError({
      ...reintersectApiErrorFields("This repository and ref are not trusted to deploy the app.", [
        "appId",
      ]),
      repository: claims.repository,
    });
  const app = yield* db.app
    .findFirst({
      where: { id: appId, archivedAt: null },
      select: {
        id: true,
        organizationId: true,
        githubTrusts: {
          where: { repositoryId: claims.repository_id },
          select: { id: true, ref: true, environment: true, defaultBranch: true },
        },
      },
    })
    .pipe(Effect.mapError(() => unavailable("App storage is temporarily unavailable.")));

  if (app === null) return yield* untrusted();

  const trusts = yield* Effect.if(needsDefaultBranch(subject, app.githubTrusts), {
    onTrue: () =>
      refreshTrustDefaultBranch({
        workspaceId: app.organizationId,
        repository: claims.repository,
        repositoryId: claims.repository_id,
        trusts: app.githubTrusts,
      }).pipe(Effect.mapError(() => unavailable("App storage is temporarily unavailable."))),
    onFalse: () => Effect.succeed(app.githubTrusts),
  });
  const access = deployAccessOf(subject, trusts);

  if (Option.isNone(access)) return yield* untrusted();

  const { previewOnly } = access.value;

  yield* Effect.annotateCurrentSpan({
    "app.id": app.id,
    "app.deploy.preview_only": previewOnly,
  });

  const issued = yield* issueAppDeployToken({
    ...subject,
    previewOnly,
    appId: app.id,
    workspaceId: app.organizationId,
    repository: claims.repository,
    repositoryId: claims.repository_id,
    sha: claims.sha,
  }).pipe(Effect.mapError(() => unavailable("Deploy tokens are temporarily unavailable.")));

  return {
    appId: app.id,
    deployToken: Redacted.value(issued.token),
    expiresAt: issued.expiresAt,
    previewOnly,
  };
});
