import type {
  AuthContext,
  AuthGuardData,
  AuthGuardDecision,
  AuthGuardModel,
  AuthRedirectDestination,
  AuthRouteDecision,
  OnboardingRouteDecision,
} from "$lib/components/authGuard/types";
import { Array, Option } from "effect";
import { isJoinOfferSnoozed } from "$lib/components/onboarding/joinOfferSnooze";
import {
  CHAT_IMPORT_PROVIDERS,
  JOINER_STEPS,
  optionalStepPaths,
  stepsForFlow,
} from "$lib/components/onboarding/steps";

export type {
  AuthContext,
  AuthGuardData,
  AuthGuardDecision,
  AuthGuardModel,
  AuthRedirectDestination,
  AuthRedirectTarget,
  AuthRouteDecision,
  AuthRouteRedirectTarget,
  DomainJoinOffer,
  OnboardingRouteDecision,
  OnboardingRouteRedirectTarget,
} from "$lib/components/authGuard/types";

export const hasCompletedOnboarding = (user: AuthGuardData["user"]) =>
  !!user?.firstName && user.firstName !== "null" && !!user.lastName && user.lastName !== "null";

const hasUser = (data: AuthGuardData | undefined) => !!data?.user?.id;

const hasActiveOrganization = (data: AuthGuardData | undefined) =>
  !!data?.session?.activeOrganizationId;

const hasAnyOrganization = (data: AuthGuardData | undefined) =>
  !!data?.hasOrganizations || !!data?.member?.id;

export const getAuthRedirectDestination = (
  data: AuthGuardData | undefined,
  inviteId?: string,
): AuthRedirectDestination => {
  if (!hasUser(data)) return { reason: "no_user", targetPath: "/auth" };

  if (!hasCompletedOnboarding(data?.user)) {
    return { reason: "onboarding_incomplete", targetPath: "/onboarding/you" };
  }

  if (inviteId) return { reason: "no_member", targetPath: "/onboarding/join-workspace" };

  if (data?.domainJoinOffer && !isJoinOfferSnoozed(data.domainJoinOffer.organizationId)) {
    return { reason: "domain_join_offer", targetPath: "/onboarding/join-offer" };
  }

  if (!hasActiveOrganization(data)) {
    return hasAnyOrganization(data)
      ? { reason: "no_organization", targetPath: "/auth/pick-org" }
      : { reason: "no_member", targetPath: "/onboarding/workspace" };
  }

  if (!data?.member?.id) {
    return hasAnyOrganization(data)
      ? { reason: "no_member", targetPath: "/auth/pick-org" }
      : { reason: "no_member", targetPath: "/onboarding/workspace" };
  }

  if (!data?.activeSubscription) {
    return { reason: "no_subscription", targetPath: "/auth/no-subscription" };
  }

  return { targetPath: "/" };
};

export const getAuthGuardDecision = (
  data: AuthGuardData | undefined,
  isPending: boolean,
): AuthGuardDecision => {
  if (isPending && !data) {
    return { status: "waiting" };
  }

  const destination = getAuthRedirectDestination(data);
  if (destination.targetPath === "/") return { status: "ready" };

  return { status: "redirect", reason: destination.reason, targetPath: destination.targetPath };
};

export const getAuthGuardContext = (data: AuthGuardData | undefined): AuthContext => ({
  memberId: data?.member?.id ?? "",
  orgId: data?.session?.activeOrganizationId ?? "",
  userId: data?.user?.id ?? "",
  featurebaseHash: data?.featurebaseHash,
  featurebaseToken: data?.featurebaseToken,
  intercomHash: data?.intercomHash,
  intercomToken: data?.intercomToken,
  meilisearchToken: data?.meilisearchToken,
  usesPublicEmailDomain: data?.usesPublicEmailDomain ?? false,
  activeSubscription: data?.activeSubscription,
  subscriptions: data?.subscriptions ?? [],
});

export const getAuthGuardModel = (
  data: AuthGuardData | undefined,
  isPending: boolean,
): AuthGuardModel => ({
  context: getAuthGuardContext(data),
  decision: getAuthGuardDecision(data, isPending),
});

export const getAuthRouteDecision = (
  data: AuthGuardData | undefined,
  currentPath: string,
): AuthRouteDecision => {
  if (currentPath.startsWith("/auth/accept-invite")) return { status: "ready" };
  if (currentPath === "/auth/google/complete") return { status: "ready" };
  if (currentPath.startsWith("/auth/mcp")) return { status: "ready" };
  if (currentPath.startsWith("/auth/join/")) return { status: "ready" };

  const destination = getAuthRedirectDestination(data);

  if (destination.targetPath === "/auth" && currentPath.startsWith("/auth")) {
    return { status: "ready" };
  }
  if (destination.targetPath === "/auth/pick-org" && currentPath === "/auth/pick-org") {
    return { status: "ready" };
  }
  if (
    destination.targetPath === "/auth/no-subscription" &&
    (currentPath === "/auth/no-subscription" || currentPath === "/auth/pick-org")
  ) {
    return { status: "ready" };
  }

  if (destination.targetPath === "/auth") return { status: "ready" };
  return { status: "redirect", targetPath: destination.targetPath };
};

const COMPLETED_REQUIRED_PATHS = ["/onboarding/you", "/onboarding/workspace"];

const trimTrailingSlash = (path: string) => path.replace(/\/+$/, "");

const isResumableOnboardingPath = (steps: ReturnType<typeof stepsForFlow>, currentPath: string) =>
  Array.some(
    [...optionalStepPaths(steps), ...optionalStepPaths(JOINER_STEPS)],
    (path) => path === trimTrailingSlash(currentPath),
  );

const isCompletedRequiredPath = (currentPath: string) =>
  Array.some(COMPLETED_REQUIRED_PATHS, (path) => path === trimTrailingSlash(currentPath));

const firstOptionalStepPath = (steps: ReturnType<typeof stepsForFlow>) =>
  Array.findFirst(steps, (step) => !step.required).pipe(
    Option.map((step) => step.path),
    Option.getOrElse(() => "/" as const),
  );

export const getOnboardingRouteDecision = (
  data: AuthGuardData | undefined,
  currentPath: string,
  inviteId?: string,
): OnboardingRouteDecision => {
  const destination = getAuthRedirectDestination(data, inviteId);
  const ownerSteps = stepsForFlow("owner", {
    omitDomain: data?.usesPublicEmailDomain === true,
    importProviders: CHAT_IMPORT_PROVIDERS,
    omitTeam: false,
  });
  const normalizedPath = trimTrailingSlash(currentPath);

  if (
    destination.targetPath === "/" &&
    data?.usesPublicEmailDomain === true &&
    normalizedPath === "/onboarding/domain"
  ) {
    return { status: "redirect", inviteId, targetPath: firstOptionalStepPath(ownerSteps) };
  }

  if (destination.targetPath === "/" && isResumableOnboardingPath(ownerSteps, normalizedPath)) {
    return { status: "ready", inviteId };
  }

  if (destination.targetPath === "/" && isCompletedRequiredPath(normalizedPath)) {
    return { status: "redirect", inviteId, targetPath: firstOptionalStepPath(ownerSteps) };
  }

  if (destination.targetPath.startsWith("/onboarding/") && currentPath === destination.targetPath) {
    return { status: "ready", inviteId };
  }

  return { status: "redirect", inviteId, targetPath: destination.targetPath };
};
