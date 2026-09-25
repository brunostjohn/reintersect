import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

export type DomainPreviewReason = "invalid" | "public" | "mismatch" | "claimed";

export const DOMAIN_HEADING = m.settings_workspace_domain_heading();

export const CLAIM_DOMAIN_LABEL = m.settings_workspace_domain_claim();

export const RELEASE_DOMAIN_LABEL = m.settings_workspace_domain_release_domain();

export const KEEP_DOMAIN_LABEL = m.settings_workspace_domain_keep();

export const RELEASE_LABEL = m.settings_workspace_domain_release();

export const TRY_AGAIN_LABEL = m.common_actions_try_again();

export const ADMIN_NO_DOMAIN_LINE = m.settings_workspace_domain_admin_no_domain();

export const NOT_WORKSPACE_OWNER_LINE = m.settings_workspace_domain_not_owner();

export const NO_DOMAIN_CLAIMED_LINE = m.settings_workspace_domain_none_claimed();

export const DOMAIN_CLAIM_FAILED_LINE = m.settings_workspace_domain_claim_failed();

export const DOMAIN_RELEASE_FAILED_LINE = m.settings_workspace_domain_release_failed();

export const DOMAIN_AUTO_JOIN_FAILED_LINE = m.settings_workspace_domain_auto_join_failed();

export const DOMAIN_PREVIEW_FAILED_LINE = m.settings_workspace_domain_preview_failed();

export const domainDescription = (workspace: string) =>
  m.settings_workspace_domain_description({ workspace });

export interface ClaimedDomainLineOptions {
  domain: string;
  autoJoin: boolean;
}

export const claimedDomainLine = (options: ClaimedDomainLineOptions) =>
  options.autoJoin
    ? m.settings_workspace_domain_claimed_auto_join({ domain: options.domain })
    : m.settings_workspace_domain_claimed_invite_only({ domain: options.domain });

export const domainClaimedLine = (options: ClaimedDomainLineOptions) => claimedDomainLine(options);

export const autoJoinLabel = (domain: string) =>
  m.settings_workspace_domain_auto_join_label({ domain });

export const domainReasonLine = (reason: DomainPreviewReason, domain: string) =>
  Match.value(reason).pipe(
    Match.when("invalid", () => m.settings_workspace_domain_reason_invalid()),
    Match.when("public", () => m.settings_workspace_domain_reason_public({ domain })),
    Match.when("mismatch", () => m.settings_workspace_domain_reason_mismatch()),
    Match.when("claimed", () => m.settings_workspace_domain_reason_claimed({ domain })),
    Match.exhaustive,
  );

export const adminDomainLine = (options: ClaimedDomainLineOptions) => claimedDomainLine(options);

export const releaseConfirmTitle = (domain: string) =>
  m.settings_workspace_domain_release_confirm_title({ domain });

export const releaseConfirmBody = (options: { domain: string; workspace: string }) =>
  m.settings_workspace_domain_release_confirm_body(options);
