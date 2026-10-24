import type { ModelShareReserve } from "@reintersect/effect/schema";
import type { ShareArgs, ShareRequest } from "@/components/settings/agents/types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useState } from "react";
import { runMutation } from "@/lib/runMutation";

export const useAccountSharing = (enabled: boolean) => {
  const z = useZero();
  const [rows, details] = useQuery(enabled && queries.modelPool.shares());
  const [workspace] = useQuery(enabled && queries.orgs.current());
  const [request, setRequest] = useState<ShareRequest | null>(null);
  const shares = rows ?? [];

  return {
    shares,
    loading: enabled && shares.length === 0 && details.type === "unknown",
    failed: details.type === "error",
    workspaceName: workspace?.name,
    request,
    shareOf: (authId: string) =>
      Option.getOrUndefined(Array.findFirst(shares, (share) => share.authId === authId)),
    openShare: (authId: string | null) => setRequest({ kind: "share", authId }),
    openReserve: (authId: string, reservePercent: ModelShareReserve) =>
      setRequest({ kind: "reserve", authId, reservePercent }),
    close: () => setRequest(null),
    share: (args: ShareArgs) =>
      runMutation(z.mutate(mutators.modelPool.share(args)), {
        title: m.settings_agents_pool_share_failed(),
      }),
    setReserve: (args: ShareArgs) =>
      runMutation(z.mutate(mutators.modelPool.setReserve(args)), {
        title: m.settings_agents_pool_reserve_failed(),
      }),
    stopSharing: (authId: string) =>
      runMutation(z.mutate(mutators.modelPool.unshare({ authId })), {
        title: m.settings_agents_pool_unshare_failed(),
      }),
  };
};

export type AccountSharing = ReturnType<typeof useAccountSharing>;
