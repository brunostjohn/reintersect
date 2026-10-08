import type { ConversationType } from "@reintersect/database/browser";
import type { HarnessKind } from "@/lib/agents/agentKind";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useAgentHarnessesFlag } from "@/hooks/agents/useAgentHarnessesFlag";
import { useAgentModelProviderGate } from "@/hooks/agents/useAgentModelProviderGate";
import { agentAvailability, resolveAgentKind } from "@/lib/agents/agentKind";
import { readAgentKind, saveAgentKind } from "@/lib/agents/model";
import { auth } from "@/lib/auth";

export const useAgentKindSelection = () => {
  const router = useRouter();
  const flagEnabled = useAgentHarnessesFlag();
  const { data: session } = auth.useSession();
  const userId = session?.user.id;
  const orgId = session?.session.activeOrganizationId ?? undefined;
  const providers = useAgentModelProviderGate();
  const [chosen, setChosen] = useState<ConversationType>();
  const [awaiting, setAwaiting] = useState<HarnessKind>();
  const stored = useMemo(() => readAgentKind({ userId, orgId }), [userId, orgId]);
  const availability = agentAvailability({
    connected: providers.connectedProviders,
    stale: providers.staleProviders,
  });
  const awaitedReady = awaiting !== undefined && availability[awaiting] === "ready";
  const agent = flagEnabled
    ? resolveAgentKind({ remembered: chosen ?? stored, availability })
    : "reintersect";

  useEffect(() => {
    if (!(awaitedReady && awaiting)) return;
    setAwaiting(undefined);
    setChosen(awaiting);
    saveAgentKind(awaiting, { userId, orgId });
  }, [awaitedReady, awaiting, userId, orgId]);

  return {
    flagEnabled,
    loading: providers.loading,
    availability,
    agent,
    select: (kind: ConversationType) => {
      setAwaiting(undefined);
      setChosen(kind);
      saveAgentKind(kind, { userId, orgId });
    },
    connect: (kind: HarnessKind) => {
      setAwaiting(kind);
      router.push("/settings/agents/providers");
    },
  };
};
