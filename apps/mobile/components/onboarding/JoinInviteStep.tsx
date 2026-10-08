import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Effect, Option } from "effect";
import { ActivityIndicator, View } from "react-native";
import { AuthScaffold } from "@/components/auth/AuthScaffold";
import { OrgLogo } from "@/components/OrgLogo";
import { markOnboardingSetupPending } from "@/components/onboarding/setupLaunch";
import { useTheme } from "@/hooks/useTheme";
import { entityImageUri, LARGE_AVATAR_RUNG } from "@/lib/apolloCdn";
import { auth } from "@/lib/auth";
import { ReintersectClientRuntime } from "@/lib/effect/client";
import { InviteRPCClient, WorkspaceRPCClient } from "@/lib/effect/rpc";
import { haptics } from "@/lib/haptics";
import { clearPendingInviteId } from "@/lib/pendingInvite";

export interface JoinInviteStepProps {
  inviteId: string;
  onDismiss: () => void;
  footer?: ReactNode;
}

const loadInvite = (id: string) =>
  Effect.flatMap(WorkspaceRPCClient, (client) => client.WorkspaceGetInvite({ id }));

const acceptInvite = (id: string) =>
  Effect.flatMap(InviteRPCClient, (client) => client.AcceptInvite({ id }));

export const JoinInviteStep = ({ inviteId, onDismiss, footer }: JoinInviteStepProps) => {
  const theme = useTheme();
  const { data: session, refetch: refetchSession } = auth.useSession();
  const { refetch: refetchOrganizations } = auth.useListOrganizations();
  const userId = session?.user.id;

  const invitation = useQuery({
    queryKey: ["onboardingInvitation", inviteId],
    retry: false,
    queryFn: ({ signal }) => ReintersectClientRuntime.runPromise(loadInvite(inviteId), { signal }),
  });
  const invite = invitation.data;

  const joinMutation = useMutation({
    mutationKey: ["onboarding", "joinWorkspace", inviteId],
    mutationFn: async () => {
      const result = await ReintersectClientRuntime.runPromise(acceptInvite(inviteId));
      if (userId) markOnboardingSetupPending(userId);
      const { error } = await auth.organization.setActive({
        organizationId: result.invitation.organizationId,
      });
      if (error) throw error;
      await clearPendingInviteId();
      await Promise.all([refetchSession(), refetchOrganizations()]);
    },
    onSuccess: () => haptics.success(),
    onError: (cause) => captureException(cause),
  });

  const subtitle = () => {
    if (invite)
      return m.onboarding_join_workspace_invited_by({ inviterName: invite.inviterFirstName });
    if (invitation.isError) return m.mobile_onboarding_invite_load_failed();
    return m.onboarding_join_workspace_description();
  };

  return (
    <AuthScaffold
      testID="onboardingScreen"
      title={invite?.orgName}
      subtitle={subtitle()}
      hero={
        invite ? (
          <OrgLogo
            id={invite.orgId}
            name={invite.orgName}
            uri={entityImageUri({
              image: Option.getOrUndefined(invite.orgProfile),
              imageTransformedAt: invite.orgImageTransformedAt,
              context: "avatar",
              width: LARGE_AVATAR_RUNG,
            })}
            size="lg"
          />
        ) : undefined
      }
      footer={footer}
    >
      {invitation.isPending ? <ActivityIndicator /> : null}
      <View className="gap-3">
        {invitation.isError ? null : (
          <Button
            testID="onboardingJoinWorkspace"
            variant="brand"
            disabled={!invite || joinMutation.isPending}
            onPress={() => joinMutation.mutate()}
          >
            {joinMutation.isPending ? <ActivityIndicator color={theme.brandForeground} /> : null}
            <Text>{m.onboarding_join_workspace_join()}</Text>
          </Button>
        )}
        <Button variant="outline" disabled={joinMutation.isPending} onPress={onDismiss}>
          <Text>{m.mobile_onboarding_skip_invitation()}</Text>
        </Button>
        {joinMutation.isError ? (
          <Text className="text-center text-destructive text-sm">{m.onboarding_join_failed()}</Text>
        ) : null}
      </View>
    </AuthScaffold>
  );
};
