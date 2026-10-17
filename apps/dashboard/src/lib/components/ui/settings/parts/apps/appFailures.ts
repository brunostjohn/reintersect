import { m } from "@reintersect/copy/messages";
import { Match, Option, Predicate, Record } from "effect";

type AppsRpcFailure =
  | { readonly _tag: "AppSlugUnavailableError"; readonly reason: "taken" | "reserved" }
  | {
      readonly _tag: "AppRegistryLimitError";
      readonly resource: "envVars" | "domains" | "githubTrusts";
      readonly limit: number;
    }
  | {
      readonly _tag: "AppDomainNotAllowedError";
      readonly reason: "public-suffix" | "reserved" | "duplicate";
    }
  | { readonly _tag: "AppGithubRepositoryNotFoundError"; readonly repository: string }
  | {
      readonly _tag: "AppVersionNotDeployableError";
      readonly reason: "NotFound" | "NotHosted" | "Archived" | "Preview" | "MissingBundle";
    }
  | { readonly _tag: string };

interface FailureEnvelope {
  readonly _tag: "EffectQueryFailure";
  readonly failure: AppsRpcFailure;
}

const isFailureEnvelope = (error: unknown): error is FailureEnvelope =>
  Predicate.isRecord(error) &&
  error._tag === "EffectQueryFailure" &&
  Predicate.isRecord(error.failure) &&
  Predicate.isString(error.failure._tag);

const LIMIT_LINES = {
  envVars: (limit: number) => m.apps_error_env_vars_limit({ limit }),
  domains: (limit: number) => m.apps_error_domains_limit({ limit }),
  githubTrusts: (limit: number) => m.apps_error_github_trusts_limit({ limit }),
} as const;

const DOMAIN_LINES = {
  "public-suffix": () => m.apps_error_domain_public_suffix(),
  reserved: () => m.apps_error_domain_reserved(),
  duplicate: () => m.apps_error_domain_duplicate(),
} as const;

const TAG_LINES: Record.ReadonlyRecord<string, () => string> = {
  AppsDisabledError: () => m.apps_error_disabled(),
  UnauthorizedError: () => m.apps_error_unauthorized(),
  AppNotFoundError: () => m.apps_error_not_found(),
  AppArchivedError: () => m.apps_error_archived(),
  AppEnvVarNotFoundError: () => m.apps_error_env_var_not_found(),
  AppDomainNotFoundError: () => m.apps_error_domain_not_found(),
  AppDomainLookupFailedError: () => m.apps_error_domain_lookup_failed(),
  AppGithubTrustNotFoundError: () => m.apps_error_github_trust_not_found(),
  AppDeliveryNotFoundError: () => m.apps_error_delivery_not_found(),
  AppDeliveryNotReplayableError: () => m.apps_error_delivery_not_replayable(),
  AppNotHostedError: () => m.apps_error_not_hosted(),
  AppRuntimeLogsUnavailableError: () => m.apps_error_runtime_logs_unavailable(),
  AppRollbackFailedError: () => m.apps_error_rollback_failed(),
  AppFieldManagedByManifestError: () => m.apps_error_field_managed_by_manifest(),
  AppIconSetInCodeError: () => m.apps_error_icon_set_in_code(),
  AppMcpHostUnverifiedError: () => m.apps_error_mcp_host_unverified(),
  AppSourceNotFoundError: () => m.apps_error_source_not_found(),
  HostedRepositoryMoveInProgressError: () => m.apps_error_source_moving(),
  HostedRepositoryMoveRefusedError: () => m.apps_error_source_not_movable(),
  HostedRepositoryGithubUnavailableError: () => m.apps_error_source_github_unavailable(),
};

export const appsFailureTag = (error: unknown) =>
  isFailureEnvelope(error) ? Option.some(error.failure._tag) : Option.none();

export const appsFailureLine = (error: unknown, fallback: string) => {
  if (!isFailureEnvelope(error)) return fallback;

  return Match.value(error.failure).pipe(
    Match.tag("AppSlugUnavailableError", ({ reason }) =>
      reason === "reserved" ? m.apps_error_slug_reserved() : m.apps_error_slug_taken(),
    ),
    Match.tag("AppRegistryLimitError", ({ resource, limit }) => LIMIT_LINES[resource](limit)),
    Match.tag("AppDomainNotAllowedError", ({ reason }) => DOMAIN_LINES[reason]()),
    Match.tag("AppGithubRepositoryNotFoundError", ({ repository }) =>
      m.apps_error_github_repository_not_found({ repository }),
    ),
    Match.tag("AppVersionNotDeployableError", ({ reason }) =>
      reason === "MissingBundle"
        ? m.apps_error_version_missing_bundle()
        : m.apps_error_version_not_deployable(),
    ),
    Match.orElse(({ _tag }) =>
      Option.match(Record.get(TAG_LINES, _tag), {
        onNone: () => fallback,
        onSome: (line) => line(),
      }),
    ),
  );
};
