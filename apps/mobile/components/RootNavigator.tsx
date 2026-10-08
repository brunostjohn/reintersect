import { PortalHost } from "@rn-primitives/portal";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { auth } from "@/lib/auth";
import { type AuthStage, resolveAuthStage, type SubscriptionGate } from "@/lib/authStage";
import { cacheScopeForSession } from "@/lib/cacheScope";
import { domainJoinOfferQueryOptions, isDomainJoinOfferSnoozed } from "@/lib/domainJoinOffer";
import {
  cacheSubscription,
  isOfflineRequestError,
  readCachedSubscription,
} from "@/lib/offlineAccess";
import { usePendingInviteId } from "@/lib/pendingInvite";
import { hslWithAlpha, NAV_THEME, THEME } from "@/lib/theme";

interface Subscription {
  status: string;
  trialEnd?: Date | number | string | null;
}

const trialEndTime = (value: Subscription["trialEnd"]) =>
  value instanceof Date ? value.getTime() : new Date(value ?? 0).getTime();

const useAuthStage = (): AuthStage | undefined => {
  const {
    data: session,
    error: sessionError,
    isPending: isSessionPending,
    isRefetching: isSessionRefetching,
  } = auth.useSession();
  const {
    data: orgs,
    isPending: isOrgPending,
    isRefetching: isOrgRefetching,
  } = auth.useListOrganizations();

  const activeOrganizationId = session?.session?.activeOrganizationId;
  const userId = session?.user?.id;
  const hasCompletedProfile = !!session?.user?.firstName && !!session?.user?.lastName;
  const pendingInviteId = usePendingInviteId();
  const hasPendingInvite = !!userId && !!pendingInviteId;
  const shouldCheckDomainJoinOffer = !!userId && hasCompletedProfile && !hasPendingInvite;
  const queryClient = useQueryClient();
  const previousCacheScope = useRef<string | null>(null);
  const previousAppState = useRef(AppState.currentState);
  const signedOut = !(userId || isSessionPending || isOfflineRequestError(sessionError));
  const cacheScope =
    (userId && cacheScopeForSession(userId, activeOrganizationId)) ||
    (signedOut && "signed-out") ||
    null;

  useLayoutEffect(() => {
    if (!cacheScope) return;
    if (previousCacheScope.current && previousCacheScope.current !== cacheScope) {
      queryClient.clear();
    }
    previousCacheScope.current = cacheScope;
  }, [cacheScope, queryClient]);

  const domainJoinOfferQuery = useQuery({
    ...domainJoinOfferQueryOptions(userId ?? ""),
    enabled: shouldCheckDomainJoinOffer,
  });

  const subscriptionQuery = useQuery({
    enabled: !!activeOrganizationId && !!userId,
    queryFn: async () => {
      const subs = (await auth.subscription.list({
        fetchOptions: { throw: true },
        query: {
          customerType: "organization",
          referenceId: activeOrganizationId ?? undefined,
        },
      })) as Subscription[];

      const activeSub = subs.find((subscription) => subscription.status === "active");
      const pastDueSub = subs.find((subscription) => subscription.status === "past_due");
      const trialSub = subs.find(
        (subscription) =>
          subscription.status === "trialing" &&
          subscription.trialEnd &&
          trialEndTime(subscription.trialEnd) > Date.now(),
      );

      if (userId && activeOrganizationId) {
        if (activeSub) cacheSubscription(userId, activeOrganizationId, "active");
        else if (pastDueSub) cacheSubscription(userId, activeOrganizationId, "past_due");
        else if (trialSub)
          cacheSubscription(userId, activeOrganizationId, "trialing", trialSub.trialEnd);
        else cacheSubscription(userId, activeOrganizationId, null);
      }

      return activeSub ?? pastDueSub ?? trialSub ?? null;
    },
    queryKey: ["subscription", userId, activeOrganizationId],
  });

  useEffect(() => {
    const listener = AppState.addEventListener("change", (nextState) => {
      if (
        nextState === "active" &&
        previousAppState.current !== "active" &&
        userId &&
        activeOrganizationId
      ) {
        void subscriptionQuery.refetch();
      }
      previousAppState.current = nextState;
    });
    return () => listener.remove();
  }, [userId, activeOrganizationId, subscriptionQuery.refetch]);

  useEffect(() => {
    const subscription = subscriptionQuery.data;
    if (subscription?.status !== "trialing" || !subscription.trialEnd) return;
    const remainingMs = trialEndTime(subscription.trialEnd) - Date.now();
    if (remainingMs <= 0) return;
    const timer = setTimeout(
      () => void subscriptionQuery.refetch(),
      Math.min(remainingMs, 2_147_483_647),
    );
    return () => clearTimeout(timer);
  }, [subscriptionQuery.data, subscriptionQuery.refetch]);

  const subscriptionGate = (): SubscriptionGate => {
    if (!activeOrganizationId || subscriptionQuery.isPending) return "loading";
    if (subscriptionQuery.data?.status === "active") return "active";
    if (subscriptionQuery.data?.status === "past_due") return "past_due";
    if (
      subscriptionQuery.data?.status === "trialing" &&
      subscriptionQuery.data.trialEnd &&
      trialEndTime(subscriptionQuery.data.trialEnd) > Date.now()
    ) {
      return "trialing";
    }
    if (subscriptionQuery.error) {
      if (userId && isOfflineRequestError(subscriptionQuery.error)) {
        return readCachedSubscription(userId, activeOrganizationId) ?? "error";
      }
      return "error";
    }
    return "none";
  };

  const availableDomainJoinOffer =
    !!userId &&
    !!domainJoinOfferQuery.data &&
    !isDomainJoinOfferSnoozed(userId, domainJoinOfferQuery.data.organizationId);
  const domainJoinOffer =
    (shouldCheckDomainJoinOffer && domainJoinOfferQuery.isPending && "checking") ||
    (availableDomainJoinOffer && "available") ||
    "none";

  const resolvedStage = resolveAuthStage({
    activeOrganizationId,
    hasCompletedProfile,
    hasPendingInvite,
    domainJoinOffer,
    hasUser: !!session?.user,
    orgCount: orgs?.length,
    pending: isSessionPending || isOrgPending || isSessionRefetching || isOrgRefetching,
    subscription: subscriptionGate(),
  });

  const [lastSettledStage, setLastSettledStage] = useState<AuthStage | undefined>(undefined);
  if (resolvedStage && resolvedStage !== lastSettledStage) setLastSettledStage(resolvedStage);

  return lastSettledStage;
};

export const RootNavigator = () => {
  const scheme = useResolvedScheme();
  const stage = useAuthStage();

  useEffect(() => {
    if (stage) {
      SplashScreen.hideAsync();
    }
  }, [stage]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(hslWithAlpha(THEME[scheme].background, 1));
  }, [scheme]);

  return (
    <ThemeProvider value={NAV_THEME[scheme]}>
      <Stack>
        <Stack.Protected guard={stage === "loggedOut"}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="otp" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={stage === "onboarding"}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={stage === "joinOffer"}>
          <Stack.Screen name="domain-join" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={stage === "pickOrg"}>
          <Stack.Screen name="pick-org" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={stage === "subscription"}>
          <Stack.Screen name="subscription" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={stage === "subscriptionError"}>
          <Stack.Screen name="subscription-error" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={stage === "app"}>
          <Stack.Screen name="(app)" options={{ headerShown: false }} />
        </Stack.Protected>

        <Stack.Protected guard={stage !== undefined}>
          <Stack.Screen name="+not-found" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      <PortalHost />
    </ThemeProvider>
  );
};
