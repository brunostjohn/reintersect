import type { Subscription } from "@reintersect/backend/schema";
import type { AuthGuardRedirectReason } from "$lib/analytics";

export interface AuthContext {
  memberId: string;
  orgId: string;
  userId: string;
  featurebaseHash: string | undefined;
  featurebaseToken: string | undefined;
  intercomHash: string | undefined;
  intercomToken: string | undefined;
  meilisearchToken: string | undefined;
  activeSubscription: Subscription | undefined;
  subscriptions: readonly Subscription[];
}

export type AuthRedirectTarget =
  | "/"
  | "/auth"
  | "/auth/no-subscription"
  | "/auth/pick-org"
  | "/onboarding/join-workspace"
  | "/onboarding/workspace"
  | "/onboarding/you";

export type AuthGuardRedirectTarget = Exclude<AuthRedirectTarget, "/">;

export type AuthRouteRedirectTarget = AuthRedirectTarget;

export type OnboardingRouteRedirectTarget = AuthRedirectTarget;

export type AuthGuardDecision =
  | { status: "waiting" }
  | { status: "ready" }
  | {
      status: "redirect";
      reason: AuthGuardRedirectReason;
      targetPath: AuthGuardRedirectTarget;
    };

export interface AuthGuardData extends Partial<Omit<AuthContext, "memberId" | "orgId" | "userId">> {
  hasOrganizations?: boolean;
  user?: {
    id?: string;
    email?: string;
    firstName?: string | null;
    lastName?: string | null;
  };
  member?: {
    id?: string;
  };
  session?: {
    activeOrganizationId?: string | null;
  };
}

export interface AuthGuardModel {
  context: AuthContext;
  decision: AuthGuardDecision;
}

export type AuthRedirectDestination =
  | { targetPath: "/" }
  | { reason: AuthGuardRedirectReason; targetPath: Exclude<AuthRedirectTarget, "/"> };

export type AuthRouteDecision =
  | { status: "ready" }
  | { status: "redirect"; targetPath: AuthRouteRedirectTarget };

export type OnboardingRouteDecision =
  | { status: "ready"; inviteId?: string }
  | { status: "redirect"; inviteId?: string; targetPath: OnboardingRouteRedirectTarget };
