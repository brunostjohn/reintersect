import { m } from "@reintersect/copy/messages";

export type DomainReason = "invalid" | "public" | "mismatch" | "claimed";

export interface DomainClaimError {
  _tag: string;
  failure?: { _tag: string; domain?: string; reason?: string };
}

export const domainReasonLine = (reason: DomainReason, domain: string) => {
  if (reason === "invalid") return m.settings_workspace_domain_reason_invalid();
  if (reason === "public") return m.settings_workspace_domain_reason_public({ domain });
  if (reason === "mismatch") return m.settings_workspace_domain_reason_mismatch();
  return m.settings_workspace_domain_reason_claimed({ domain });
};

export const claimedDomainLine = (domain: string, autoJoin: boolean) =>
  autoJoin
    ? m.settings_workspace_domain_claimed_auto_join({ domain })
    : m.settings_workspace_domain_claimed_invite_only({ domain });

export const claimFailureLine = (error: DomainClaimError) => {
  if (error._tag !== "EffectQueryFailure" || !error.failure)
    return m.settings_workspace_domain_claim_failed();
  const { failure } = error;
  if (failure._tag === "DomainNotClaimable") {
    if (failure.reason === "unclaimed") return m.settings_workspace_domain_none_claimed();
    if (failure.reason === "invalid" || failure.reason === "public")
      return domainReasonLine(failure.reason, failure.domain ?? "");
  }
  if (failure._tag === "DomainMismatch") return m.settings_workspace_domain_reason_mismatch();
  if (failure._tag === "DomainAlreadyClaimed")
    return m.settings_workspace_domain_reason_claimed({ domain: failure.domain ?? "" });
  if (failure._tag === "NotWorkspaceOwner") return m.settings_workspace_domain_not_owner();
  return m.settings_workspace_domain_claim_failed();
};
