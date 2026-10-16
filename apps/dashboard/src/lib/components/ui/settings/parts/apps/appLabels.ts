import type {
  AppDelivery,
  AppDeliveryFailure,
  AppDeliveryStatus,
  AppDetail,
  AppEnvironmentName,
  AppInstall,
  AppMember,
  AppRuntimeWarning,
  AppVersion,
} from "./types";
import { m } from "@reintersect/copy/messages";

const SHORT_SHA_LENGTH = 7;

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const timeFormatter = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" });

export const formatAppDate = (time: number | Date) => dateFormatter.format(time);

export const formatAppDateTime = (time: number | Date) => dateTimeFormatter.format(time);

export const formatAppTime = (time: number | Date) => timeFormatter.format(time);

export const shortSha = (sha: string) => sha.slice(0, SHORT_SHA_LENGTH);

export const shortRef = (ref: string) => ref.replace(/^refs\/(?:heads|tags)\//, "");

export const HOSTING_LABELS = {
  Hosted: () => m.apps_hosting_reintersect(),
  SelfHosted: () => m.apps_hosting_self(),
} as const satisfies Record<AppDetail["hosting"], () => string>;

export const DISTRIBUTION_LABELS = {
  Private: () => m.apps_distribution_private(),
  Link: () => m.apps_distribution_link(),
} as const satisfies Record<AppDetail["distribution"], () => string>;

export const ENVIRONMENT_LABELS = {
  production: () => m.apps_environment_production(),
  preview: () => m.apps_environment_preview(),
} as const satisfies Record<AppEnvironmentName, () => string>;

export const VERSION_STATUS_LABELS = {
  Published: () => m.apps_version_status_published(),
  Preview: () => m.apps_version_status_preview(),
  Superseded: () => m.apps_version_status_superseded(),
} as const satisfies Record<AppVersion["status"], () => string>;

export const INSTALL_STATUS_LABELS = {
  Active: () => m.apps_install_status_active(),
  Suspended: () => m.apps_install_status_suspended(),
  Revoked: () => m.apps_install_status_revoked(),
  AwaitingReconsent: () => m.apps_install_status_awaiting_reconsent(),
} as const satisfies Record<AppInstall["status"], () => string>;

const DELIVERY_STATUS_LABELS = {
  pending: () => m.apps_delivery_status_pending(),
  delivered: () => m.apps_delivery_status_delivered(),
  failed: () => m.apps_delivery_status_failed(),
  dead: () => m.apps_delivery_status_dead(),
} as const satisfies Record<AppDeliveryStatus, () => string>;

const DELIVERY_FAILURE_LABELS = {
  install_unavailable: () => m.apps_delivery_failure_install_unavailable(),
  endpoint_missing: () => m.apps_delivery_failure_endpoint_missing(),
  endpoint_blocked: () => m.apps_delivery_failure_endpoint_blocked(),
  dev_server_offline: () => m.apps_delivery_failure_dev_server_offline(),
  hosted_unavailable: () => m.apps_delivery_failure_hosted_unavailable(),
  signing_key_unavailable: () => m.apps_delivery_failure_signing_key_unavailable(),
  install_config_unreadable: () => m.apps_delivery_failure_install_config_unreadable(),
  timeout: () => m.apps_delivery_failure_timeout(),
  unreachable: () => m.apps_delivery_failure_unreachable(),
  http_status: () => m.apps_delivery_failure_http_status(),
  response_too_large: () => m.apps_delivery_failure_response_too_large(),
  response_not_json: () => m.apps_delivery_failure_response_not_json(),
  response_invalid: () => m.apps_delivery_failure_response_invalid(),
  unexpected_deferral: () => m.apps_delivery_failure_unexpected_deferral(),
  gone: () => m.apps_delivery_failure_gone(),
  install_revoked: () => m.apps_delivery_failure_install_revoked(),
  app_archived: () => m.apps_delivery_failure_app_archived(),
  attempts_exhausted: () => m.apps_delivery_failure_attempts_exhausted(),
} as const satisfies Record<AppDeliveryFailure, () => string>;

export const RUNTIME_WARNING_LINES = {
  RedeployFailed: () => m.apps_runtime_warning_redeploy_failed(),
  TeardownFailed: () => m.apps_runtime_warning_teardown_failed(),
} as const satisfies Record<AppRuntimeWarning, () => string>;

export const memberName = (
  members: ReadonlyMap<string, AppMember>,
  memberId: string | null | undefined,
) => {
  const name = memberId == null ? undefined : members.get(memberId)?.name;

  return name || m.apps_member_unknown();
};

export const githubSource = (version: AppVersion) => {
  const repository = version.githubRepository ?? m.apps_version_author_github();

  return version.githubRef == null ? repository : `${repository}@${shortRef(version.githubRef)}`;
};

export const deliveryOutcome = (delivery: AppDelivery) => {
  if (delivery.failure === null) return DELIVERY_STATUS_LABELS[delivery.status]();

  return DELIVERY_FAILURE_LABELS[delivery.failure]();
};
