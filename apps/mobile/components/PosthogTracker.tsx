import type { ReactNode } from "react";
import { usePathname } from "expo-router";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { clearMobileAnalyticsContext, setMobileAnalyticsContext } from "@/lib/analytics";
import { auth } from "@/lib/auth";
import { dev } from "@/lib/constants";
import { useCachedFlag } from "@/lib/flagCache";
import { useActiveMemberIds } from "@/lib/member";
import { identifyUser, posthog, posthogConfigured, resetAnalytics } from "@/lib/posthog";

const AgentFlagContext = createContext<boolean | null>(null);

interface AgentFlagState {
  readonly scope: string;
  readonly enabled: boolean;
  readonly settled: boolean;
}

const unsettledAgentFlag = (scope: string) => (current: AgentFlagState | null) =>
  current?.scope === scope && current.settled ? current : { scope, enabled: false, settled: false };

export const useAgentsEnabled = () => useContext(AgentFlagContext);

export const PosthogTracker = ({ children }: { children: ReactNode }) => {
  const { data } = auth.useSession();
  const { data: activeOrganization } = auth.useActiveOrganization();
  const { memberId, orgId, userId } = useActiveMemberIds();
  const pathname = usePathname();

  const user = data?.user;
  const lastScreenRef = useRef<string | null>(null);
  const scope = `${userId}:${orgId}`;
  const [agentFlag, setAgentFlag] = useState<AgentFlagState | null>(null);

  useEffect(() => {
    if (user?.id !== userId) return;
    identifyUser(user);
    setMobileAnalyticsContext({ member_id: memberId, user_id: userId, workspace_id: orgId });
    const organization = activeOrganization?.id === orgId ? activeOrganization : null;
    posthog.group(
      "organization",
      orgId,
      organization
        ? {
            name: organization.name,
            slug: organization.slug,
            dateJoined: organization.createdAt.toISOString(),
          }
        : undefined,
    );
  }, [user, userId, memberId, orgId, activeOrganization]);

  useEffect(() => {
    if (dev || !posthogConfigured || user?.id !== userId) return;
    const active = { current: true };
    const unsubscribeFlags = posthog.onFeatureFlags((flags) => {
      if (active.current) setAgentFlag({ scope, enabled: flags.agents === true, settled: true });
    });
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") posthog.reloadFeatureFlags();
    });
    const timeout = setTimeout(() => {
      if (active.current) setAgentFlag(unsettledAgentFlag(scope));
    }, 8000);
    void posthog
      .reloadFeatureFlagsAsync()
      .then((flags) => {
        if (!active.current) return;
        setAgentFlag(
          flags === undefined
            ? unsettledAgentFlag(scope)
            : { scope, enabled: flags.agents === true, settled: true },
        );
      })
      .catch(() => {
        if (active.current) setAgentFlag(unsettledAgentFlag(scope));
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active.current = false;
      clearTimeout(timeout);
      unsubscribeFlags();
      appState.remove();
    };
  }, [scope, user?.id, userId]);

  useEffect(() => {
    if (lastScreenRef.current === pathname) return;
    lastScreenRef.current = pathname;
    void posthog.screen(pathname);
  }, [pathname]);

  useEffect(
    () => () => {
      clearMobileAnalyticsContext();
      resetAnalytics();
    },
    [],
  );

  const flagForScope = agentFlag?.scope === scope ? agentFlag : null;
  const settledForScope = flagForScope?.settled ? flagForScope.enabled : undefined;
  const live = dev || !posthogConfigured ? dev : settledForScope;
  const enabled = useCachedFlag({ name: "agents", live }) ?? flagForScope?.enabled ?? null;
  return <AgentFlagContext.Provider value={enabled}>{children}</AgentFlagContext.Provider>;
};
