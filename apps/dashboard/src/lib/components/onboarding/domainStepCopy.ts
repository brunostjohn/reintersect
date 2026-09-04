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

export const DOMAIN_STEP_TITLE = "Claim your domain";

export const DOMAIN_STEP_CONTINUE_LABEL = "Continue";

export const domainStepDescription = (options: { domain: string; workspace: string }) =>
  `Claim @${options.domain} so anyone with that email address lands in ${options.workspace}. Choose below whether they join automatically.`;

export const domainStepAlreadyClaimedLine = (domain: string) => `You claimed @${domain}.`;
