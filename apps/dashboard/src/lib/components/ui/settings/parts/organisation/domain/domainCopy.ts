import { Match } from "effect";

export type DomainPreviewReason = "invalid" | "public" | "mismatch" | "claimed";

export const DOMAIN_HEADING = "Email domain";

export const CLAIM_DOMAIN_LABEL = "Claim domain";

export const RELEASE_DOMAIN_LABEL = "Release domain";

export const KEEP_DOMAIN_LABEL = "Keep domain";

export const RELEASE_LABEL = "Release";

export const TRY_AGAIN_LABEL = "Try again";

export const ADMIN_NO_DOMAIN_LINE = "No domain claimed. Only the workspace owner can claim one.";

export const NOT_WORKSPACE_OWNER_LINE = "Only the workspace owner can change the email domain.";

export const NO_DOMAIN_CLAIMED_LINE = "Claim a domain before you turn this on.";

export const DOMAIN_CLAIM_FAILED_LINE = "Couldn't claim that domain. Try again.";

export const DOMAIN_RELEASE_FAILED_LINE = "Couldn't release that domain. Try again.";

export const DOMAIN_AUTO_JOIN_FAILED_LINE = "Couldn't change who can join. Try again.";

export const DOMAIN_PREVIEW_FAILED_LINE = "That check didn't finish. Try again.";

export const domainDescription = (workspace: string) =>
  `Claim your email domain so the people you work with land in ${workspace} without an invite.`;

export interface ClaimedDomainLineOptions {
  domain: string;
  autoJoin: boolean;
}

export const claimedDomainLine = (options: ClaimedDomainLineOptions) =>
  options.autoJoin
    ? `Anyone with an @${options.domain} email joins automatically.`
    : `@${options.domain} is claimed. People with that email address still need an invite.`;

export const domainClaimedLine = (options: ClaimedDomainLineOptions) => claimedDomainLine(options);

export const autoJoinLabel = (domain: string) => `Let anyone with @${domain} join`;

export const domainReasonLine = (reason: DomainPreviewReason, domain: string) =>
  Match.value(reason).pipe(
    Match.when("invalid", () => "Enter a domain like acme.com."),
    Match.when("public", () => `${domain} is a public email service, so it can't be claimed.`),
    Match.when("mismatch", () => "You can only claim the domain of your own email address."),
    Match.when(
      "claimed",
      () => `Another workspace already claimed ${domain}. Ask its owner to release it.`,
    ),
    Match.exhaustive,
  );

export const adminDomainLine = (options: ClaimedDomainLineOptions) => claimedDomainLine(options);

export const releaseConfirmTitle = (domain: string) => `Release ${domain}?`;

export const releaseConfirmBody = (options: { domain: string; workspace: string }) =>
  `New signups at @${options.domain} will no longer join ${options.workspace} automatically. Current members stay.`;
