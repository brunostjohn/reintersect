import type { ModelProvider } from "@reintersect/database";
import type { ConversationType } from "@reintersect/database/browser";
import type { QueryResultDetails } from "@reintersect/database/zero";
import { useQuery } from "@reintersect/database/zero/react";
import { lockedModelProvider } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";

export type AgentProviderBlock =
  | "loading"
  | "error"
  | "none"
  | "stale"
  | "missingForModel"
  | "missingForAgent";

interface ProviderRecord {
  provider: ModelProvider;
  refreshFailedAt: number | Date | null;
}

interface ProviderGateInput {
  rows: readonly ProviderRecord[] | undefined;
  status: QueryResultDetails["type"];
  requiredProvider?: ModelProvider | null;
  lockedProvider?: ModelProvider | null;
}

const providerLists = (rows: readonly ProviderRecord[]) => {
  const connected = Array.dedupe(rows.map((row) => row.provider));
  const usable = Array.dedupe(
    rows.filter((row) => row.refreshFailedAt === null).map((row) => row.provider),
  );
  return { connected, usable, stale: connected.filter((provider) => !usable.includes(provider)) };
};

const lockedBlock = (rows: readonly ProviderRecord[], locked: ModelProvider) => {
  const { connected, usable } = providerLists(rows);
  if (!connected.includes(locked)) return "missingForAgent";
  if (!usable.includes(locked)) return "stale";
  return null;
};

export const resolveAgentModelProviderGate = ({
  rows,
  status,
  requiredProvider,
  lockedProvider,
}: ProviderGateInput): AgentProviderBlock | null => {
  if (status === "error") return "error";
  if (status !== "complete") return "loading";
  if (lockedProvider) return lockedBlock(rows ?? [], lockedProvider);
  if (!rows?.length) return "none";
  const { usable } = providerLists(rows);
  if (usable.length === 0) return "stale";
  if (requiredProvider && !usable.includes(requiredProvider)) return "missingForModel";
  return null;
};

export const displayGateStatus = (
  rows: readonly ProviderRecord[] | undefined,
  status: ProviderGateInput["status"],
) => ((status === "unknown" || status === "cached") && rows?.length ? "complete" : status);

export const useAgentModelProviderGate = (
  requiredProvider?: ModelProvider | null,
  lockedAgent?: ConversationType,
) => {
  const [rows, details] = useQuery(queries.ai.modelProviders({}));
  const lockedProvider = Option.getOrNull(
    Option.flatMap(Option.fromNullable(lockedAgent), lockedModelProvider),
  );
  const status = details?.type ?? "unknown";
  const blockedBy = resolveAgentModelProviderGate({
    rows,
    status,
    requiredProvider,
    lockedProvider,
  });
  const displayBlockedBy = resolveAgentModelProviderGate({
    rows,
    status: displayGateStatus(rows, status),
    requiredProvider,
    lockedProvider,
  });
  const { connected, stale } = providerLists(rows ?? []);
  return {
    blockedBy,
    ready: blockedBy === null,
    displayReady: displayBlockedBy === null,
    loading: blockedBy === "loading",
    connectedProviders: connected,
    staleProviders: stale.filter(
      (provider) => lockedProvider === null || provider === lockedProvider,
    ),
  };
};
