import { m } from "@reintersect/copy/messages";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Effect } from "effect";
import { useEffect, useState } from "react";
import { claimFailureLine, domainReasonLine } from "@/components/settings/workspaceDomainCopy";
import { auth } from "@/lib/auth";
import { eq } from "@/lib/effect/client";
import { WorkspaceDomainRPCClient } from "@/lib/effect/rpc";

const PREVIEW_DEBOUNCE_MS = 300;
const PREVIEW_STALE_MS = 30_000;

export interface UseWorkspaceDomainOptions {
  orgId: string | undefined;
  claimedDomain: string | null | undefined;
  isOwner: boolean;
}

export const useWorkspaceDomain = ({
  orgId,
  claimedDomain,
  isOwner,
}: UseWorkspaceDomainOptions) => {
  const { data: session } = auth.useSession();
  const ownDomain = session?.user.email?.split("@").at(1)?.trim().toLowerCase() ?? "";
  const [typedInput, setTypedInput] = useState<string | null>(null);
  const [settledDomain, setSettledDomain] = useState("");
  const [autoJoin, setAutoJoin] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const input = typedInput ?? ownDomain;
  const typedDomain = input.trim().toLowerCase();
  const previewDomain = typedInput === null ? ownDomain : settledDomain;

  useEffect(() => {
    if (typedInput === null) return;
    const timer = setTimeout(() => setSettledDomain(typedDomain), PREVIEW_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typedDomain, typedInput]);

  const preview = useQuery(
    eq.queryOptions({
      queryKey: ["workspaceDomainPreview", orgId, previewDomain],
      enabled: isOwner && Boolean(orgId) && claimedDomain === null && previewDomain.length > 0,
      staleTime: PREVIEW_STALE_MS,
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* WorkspaceDomainRPCClient;
        return yield* client.PreviewWorkspaceDomain({ domain: previewDomain });
      }),
    }),
  );
  const claim = useMutation(
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (payload: { domain: string; autoJoin: boolean }) {
        const client = yield* WorkspaceDomainRPCClient;
        return yield* client.ClaimWorkspaceDomain(payload);
      }),
      onSuccess: () => setFailure(null),
      onError: (error) => setFailure(claimFailureLine(error)),
    }),
  );
  const release = useMutation(
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* WorkspaceDomainRPCClient;
        return yield* client.ReleaseWorkspaceDomain();
      }),
      onSuccess: () => setFailure(null),
      onError: () => setFailure(m.settings_workspace_domain_release_failed()),
    }),
  );
  const setAutoJoinEnabled = useMutation(
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (enabled: boolean) {
        const client = yield* WorkspaceDomainRPCClient;
        return yield* client.SetWorkspaceDomainAutoJoin({ enabled });
      }),
      onSuccess: () => setFailure(null),
      onError: () => setFailure(m.settings_workspace_domain_auto_join_failed()),
    }),
  );

  const previewCurrent = previewDomain === typedDomain && preview.data?.domain === typedDomain;
  const claimLocked = claim.isPending || claim.isSuccess;
  const unclaimable = previewCurrent && preview.data?.claimable === false;

  return {
    autoJoin,
    canClaim:
      previewCurrent &&
      Boolean(preview.data?.claimable) &&
      !preview.isFetching &&
      !preview.isError &&
      !claimLocked,
    claim: () => {
      setFailure(null);
      claim.mutate({ autoJoin, domain: typedDomain });
    },
    claimLocked,
    failure,
    input,
    previewFailed: preview.isError && previewDomain === typedDomain,
    previewReason:
      previewCurrent && preview.data?.reason
        ? domainReasonLine(preview.data.reason, typedDomain)
        : null,
    release: () => release.mutate(undefined),
    releaseLocked: release.isPending || release.isSuccess || setAutoJoinEnabled.isPending,
    retryPreview: () => {
      void preview.refetch();
    },
    setAutoJoin,
    setInput: (value: string) => {
      setTypedInput(value);
      setFailure(null);
    },
    toggleAutoJoin: (enabled: boolean) => {
      setFailure(null);
      setAutoJoinEnabled.mutate(enabled);
    },
    toggleLocked: setAutoJoinEnabled.isPending || release.isPending,
    typedDomain,
    unclaimable,
  };
};
