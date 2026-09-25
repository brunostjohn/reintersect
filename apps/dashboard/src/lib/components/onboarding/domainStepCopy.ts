import { m } from "@reintersect/copy/messages";

export {
  autoJoinLabel,
  CLAIM_DOMAIN_LABEL,
  claimedDomainLine,
  DOMAIN_CLAIM_FAILED_LINE,
  DOMAIN_PREVIEW_FAILED_LINE,
  type DomainPreviewReason,
  domainClaimedLine,
  domainReasonLine,
  NOT_WORKSPACE_OWNER_LINE,
  TRY_AGAIN_LABEL,
} from "$lib/components/ui/settings/parts/organisation/domain/domainCopy";

export const DOMAIN_STEP_TITLE = m.onboarding_domain_title();

export const DOMAIN_STEP_CONTINUE_LABEL = m.common_actions_continue();

export const domainStepDescription = (options: { domain: string; workspace: string }) =>
  m.onboarding_domain_description({ domain: options.domain, workspace: options.workspace });

export const domainStepAlreadyClaimedLine = (domain: string) =>
  m.onboarding_domain_already_claimed({ domain });
