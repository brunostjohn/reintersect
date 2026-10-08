import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Effect } from "effect";
import { markOnboardingSetupPending } from "@/components/onboarding/setupLaunch";
import { captureMobileEvent } from "@/lib/analytics";
import { auth } from "@/lib/auth";
import { domainJoinOfferQueryKey, snoozeDomainJoinOffer } from "@/lib/domainJoinOffer";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { DomainJoinRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";

const acceptOffer = (organizationId: string) =>
  Effect.flatMap(DomainJoinRPCClient, (client) => client.AcceptDomainJoinOffer({ organizationId }));

const dismissOffer = (organizationId: string) =>
  Effect.flatMap(DomainJoinRPCClient, (client) =>
    client.DismissDomainJoinOffer({ organizationId }),
  );

export const useDomainJoinActions = (userId: string) => {
  const queryClient = useQueryClient();
  const { refetch: refetchSession } = auth.useSession();
  const { refetch: refetchOrganizations } = auth.useListOrganizations();

  const leaveOffer = () => queryClient.setQueryData(domainJoinOfferQueryKey(userId), null);

  const acceptMutation = useMutation({
    mutationFn: async (organizationId: string) => {
      const accepted = await ReintersectClientRuntime.runPromise(acceptOffer(organizationId));
      markOnboardingSetupPending(userId);
      await auth.organization.setActive({
        organizationId: accepted.organizationId,
        fetchOptions: { throw: true },
      });
      await Promise.all([refetchSession(), refetchOrganizations()]);
      return accepted;
    },
    onSuccess: (accepted) => {
      haptics.success();
      captureMobileEvent("domain_join_offer_accepted", {
        target_workspace_id: accepted.organizationId,
      });
      leaveOffer();
    },
    onError: (cause) => captureException(cause),
  });

  const dismissMutation = useMutation({
    mutationFn: (organizationId: string) =>
      ReintersectClientRuntime.runPromise(dismissOffer(organizationId)),
    onSuccess: leaveOffer,
    onError: (cause) => captureException(cause),
  });

  const notNow = (organizationId: string) => {
    snoozeDomainJoinOffer(userId, organizationId);
    captureMobileEvent("domain_join_offer_snoozed", { target_workspace_id: organizationId });
    leaveOffer();
  };

  const failure =
    (acceptMutation.isError && m.onboarding_join_failed()) ||
    (dismissMutation.isError && m.onboarding_join_offer_dismiss_failed()) ||
    null;

  return {
    accept: acceptMutation.mutate,
    accepting: acceptMutation.isPending,
    busy: acceptMutation.isPending || dismissMutation.isPending,
    dismiss: dismissMutation.mutate,
    failure,
    notNow,
  };
};
