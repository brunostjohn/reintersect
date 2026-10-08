export type AuthStage =
  | "loggedOut"
  | "onboarding"
  | "joinOffer"
  | "pickOrg"
  | "subscription"
  | "subscriptionError"
  | "app";

export type SubscriptionGate = "loading" | "active" | "past_due" | "trialing" | "none" | "error";

export interface ResolveAuthStageOptions {
  readonly pending: boolean;
  readonly hasUser: boolean;
  readonly hasCompletedProfile: boolean;
  readonly hasPendingInvite: boolean;
  readonly domainJoinOffer: "checking" | "available" | "none";
  readonly orgCount: number | undefined;
  readonly activeOrganizationId: string | null | undefined;
  readonly subscription: SubscriptionGate;
}

export const resolveAuthStage = (options: ResolveAuthStageOptions): AuthStage | undefined => {
  if (options.pending) return undefined;
  if (!options.hasUser) return "loggedOut";
  if (!options.hasCompletedProfile) return "onboarding";
  if (options.hasPendingInvite) return "onboarding";
  if (options.domainJoinOffer === "checking") return undefined;
  if (options.domainJoinOffer === "available") return "joinOffer";

  if (typeof options.activeOrganizationId === "string") {
    if (options.subscription === "loading") return undefined;
    if (options.subscription === "error") return "subscriptionError";
    if (options.subscription === "none") return "subscription";
    return "app";
  }

  if (options.orgCount === 0) return "onboarding";
  return "pickOrg";
};
