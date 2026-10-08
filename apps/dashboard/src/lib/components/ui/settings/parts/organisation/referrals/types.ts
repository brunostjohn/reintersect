import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";

export type ReferralCodeRow = Pick<
  NonNullable<QueryResultType<typeof queries.orgs.workspaceReferralCode>>,
  "code" | "maxUses" | "useCount" | "expiresAt" | "revokedAt"
>;

export type ReferralAvailability = "open" | "used_up" | "closed";

export type ReferralCopyTarget = FrontendAnalyticsEventProperties["referral_link_copied"]["copied"];

export interface ReferralLinkView {
  readonly status: "ready";
  readonly code: string;
  readonly url: string;
  readonly displayUrl: string;
  readonly availability: ReferralAvailability;
  readonly rules: string;
  readonly note: string | null;
}

export type ReferralView =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | { readonly status: "empty" }
  | ReferralLinkView;
