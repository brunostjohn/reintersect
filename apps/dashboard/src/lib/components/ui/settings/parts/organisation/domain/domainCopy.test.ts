import { describe, expect, it } from "vitest";
import {
  ADMIN_NO_DOMAIN_LINE,
  adminDomainLine,
  autoJoinLabel,
  CLAIM_DOMAIN_LABEL,
  claimedDomainLine,
  DOMAIN_AUTO_JOIN_FAILED_LINE,
  DOMAIN_CLAIM_FAILED_LINE,
  DOMAIN_HEADING,
  DOMAIN_PREVIEW_FAILED_LINE,
  DOMAIN_RELEASE_FAILED_LINE,
  type DomainPreviewReason,
  domainClaimedLine,
  domainDescription,
  domainReasonLine,
  KEEP_DOMAIN_LABEL,
  NO_DOMAIN_CLAIMED_LINE,
  NOT_WORKSPACE_OWNER_LINE,
  RELEASE_DOMAIN_LABEL,
  RELEASE_LABEL,
  releaseConfirmBody,
  releaseConfirmTitle,
  TRY_AGAIN_LABEL,
} from "./domainCopy";

const DOMAIN = "acme.com";
const WORKSPACE = "Acme";
const REASONS: readonly DomainPreviewReason[] = ["invalid", "public", "mismatch", "claimed"];

const BANNED_PATTERNS: readonly RegExp[] = [/—/, /–/, /could not/i, /please/i, /\bwe\b/i];

const EVERY_LINE = [
  ADMIN_NO_DOMAIN_LINE,
  CLAIM_DOMAIN_LABEL,
  DOMAIN_AUTO_JOIN_FAILED_LINE,
  DOMAIN_CLAIM_FAILED_LINE,
  DOMAIN_HEADING,
  DOMAIN_PREVIEW_FAILED_LINE,
  DOMAIN_RELEASE_FAILED_LINE,
  KEEP_DOMAIN_LABEL,
  NO_DOMAIN_CLAIMED_LINE,
  NOT_WORKSPACE_OWNER_LINE,
  RELEASE_DOMAIN_LABEL,
  RELEASE_LABEL,
  TRY_AGAIN_LABEL,
  autoJoinLabel(DOMAIN),
  domainDescription(WORKSPACE),
  releaseConfirmTitle(DOMAIN),
  releaseConfirmBody({ domain: DOMAIN, workspace: WORKSPACE }),
  claimedDomainLine({ domain: DOMAIN, autoJoin: true }),
  claimedDomainLine({ domain: DOMAIN, autoJoin: false }),
  adminDomainLine({ domain: DOMAIN, autoJoin: true }),
  adminDomainLine({ domain: DOMAIN, autoJoin: false }),
  ...REASONS.map((reason) => domainReasonLine(reason, DOMAIN)),
];

const UNIQUE_LINES = [...new Set(EVERY_LINE)];

describe("claimedDomainLine", () => {
  it("promises automatic joining while auto-join is on", () => {
    const line = claimedDomainLine({ domain: DOMAIN, autoJoin: true });

    expect(line).toContain(`@${DOMAIN}`);
    expect(line).toContain("automatically");
  });

  it("asks for an invite while auto-join is off", () => {
    const line = claimedDomainLine({ domain: DOMAIN, autoJoin: false });

    expect(line).toContain(`@${DOMAIN}`);
    expect(line).toContain("invite");
    expect(line).not.toContain("automatically");
  });

  it("reads the same through domainClaimedLine", () => {
    for (const autoJoin of [true, false]) {
      expect(domainClaimedLine({ domain: DOMAIN, autoJoin })).toBe(
        claimedDomainLine({ domain: DOMAIN, autoJoin }),
      );
    }
  });
});

describe("adminDomainLine", () => {
  it("matches claimedDomainLine in both states", () => {
    for (const autoJoin of [true, false]) {
      expect(adminDomainLine({ domain: DOMAIN, autoJoin })).toBe(
        claimedDomainLine({ domain: DOMAIN, autoJoin }),
      );
    }
  });
});

describe("domainDescription", () => {
  it("names the workspace the domain lands people in", () => {
    expect(domainDescription(WORKSPACE)).toContain(WORKSPACE);
  });
});

describe("voice", () => {
  it.each(UNIQUE_LINES)("keeps %s free of banned copy", (line) => {
    for (const pattern of BANNED_PATTERNS) {
      expect(line).not.toMatch(pattern);
    }
  });
});
