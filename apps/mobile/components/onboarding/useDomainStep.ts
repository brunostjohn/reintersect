import { m } from "@reintersect/copy/messages";
import { useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Duration, Effect } from "effect";
import { claimFailureLine, domainReasonLine } from "@/components/settings/workspaceDomainCopy";
import { auth } from "@/lib/auth";
import { eq } from "@/lib/effect/client";
import { WorkspaceDomainRPCClient } from "@/lib/effect/rpc";

const PREVIEW_STALE = Duration.seconds(30);

interface DomainStateLineOptions {
  domain: string;
  alreadyClaimed: boolean;
  previewing: boolean;
  claimable: boolean;
  reason: "invalid" | "public" | "mismatch" | "claimed" | null;
}

const domainStateLine = ({
  domain,
  alreadyClaimed,
  previewing,
  claimable,
  reason,
}: DomainStateLineOptions) => {
  if (alreadyClaimed) return m.onboarding_domain_already_claimed({ domain });
  if (previewing || claimable || reason === null) return null;
  return domainReasonLine(reason, domain);
};

export const useDomainStep = () => {
  const { data: session } = auth.useSession();
  const [org] = useZeroQuery(queries.orgs.current());
  const ownDomain = session?.user.email?.split("@").at(1)?.trim().toLowerCase() ?? "";
  const claimedDomain = org?.emailDomain ?? "";
  const alreadyClaimed = claimedDomain.length > 0;
  const domain = alreadyClaimed ? claimedDomain : ownDomain;

  const preview = useQuery(
    eq.queryOptions({
      queryKey: ["onboardingDomainPreview", ownDomain],
      enabled: ownDomain.length > 0 && !alreadyClaimed,
      staleTime: Duration.toMillis(PREVIEW_STALE),
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* WorkspaceDomainRPCClient;
        return yield* client.PreviewWorkspaceDomain({ domain: ownDomain });
      }),
    }),
  );

  const claimMutation = useMutation(
    eq.mutationOptions({
      mutationKey: ["onboardingClaimDomain"],
      mutationFn: Effect.fnUntraced(function* (payload: { domain: string; autoJoin: boolean }) {
        const client = yield* WorkspaceDomainRPCClient;
        return yield* client.ClaimWorkspaceDomain(payload);
      }),
    }),
  );

  const claimable = preview.data?.claimable === true;
  const previewing = preview.isFetching;

  return {
    claim: (onClaimed: () => void) =>
      claimMutation.mutate({ autoJoin: true, domain: ownDomain }, { onSuccess: onClaimed }),
    claimable,
    claimed: alreadyClaimed || claimMutation.isSuccess,
    claiming: claimMutation.isPending,
    domain,
    failure: claimMutation.error ? claimFailureLine(claimMutation.error) : null,
    previewFailed: preview.isError,
    previewing,
    retryPreview: () => void preview.refetch(),
    stateLine: domainStateLine({
      alreadyClaimed,
      claimable,
      domain,
      previewing,
      reason: preview.data?.reason ?? null,
    }),
    workspace: org?.name ?? m.common_labels_workspace(),
  };
};
