import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { AuthScaffold } from "@/components/auth/AuthScaffold";
import { AuthTextAction } from "@/components/auth/AuthTextAction";
import { JoinInviteStep } from "@/components/onboarding/JoinInviteStep";
import { useOnboardingSteps } from "@/components/onboarding/useOnboardingSteps";
import { WorkspaceStep } from "@/components/onboarding/WorkspaceStep";
import { YouStep } from "@/components/onboarding/YouStep";
import { useSignOut } from "@/hooks/useSignOut";
import { auth } from "@/lib/auth";
import { clearPendingInviteId, usePendingInviteId } from "@/lib/pendingInvite";

export default function Onboarding() {
  const { inviteId } = useLocalSearchParams<{ inviteId?: string }>();
  const { data: session, refetch: refetchSession } = auth.useSession();
  const { data: organizations, refetch: refetchOrganizations } = auth.useListOrganizations();
  const [dismissedInviteId, setDismissedInviteId] = useState<string | null>(null);
  const signOutMutation = useSignOut();
  const profileIncomplete = !(session?.user?.firstName && session?.user?.lastName);
  const visibleInviteId = inviteId === dismissedInviteId ? null : inviteId;
  const storedInviteId = usePendingInviteId();
  const pendingInviteId = visibleInviteId || storedInviteId;
  const existingOrganization = organizations?.[0];
  const steps = useOnboardingSteps(pendingInviteId ? "joiner" : "owner");

  const activateMutation = useMutation({
    mutationKey: ["onboarding", "activateWorkspace"],
    mutationFn: async (organizationId: string) => {
      const { error } = await auth.organization.setActive({ organizationId });
      if (error) throw error;
      await refetchSession();
    },
    onError: (cause) => captureException(cause),
  });

  const dismissInvitation = async () => {
    await clearPendingInviteId();
    setDismissedInviteId(inviteId ?? null);
    await Promise.all([refetchSession(), refetchOrganizations()]);
  };

  const differentAccount = (
    <AuthTextAction
      label={m.onboarding_use_different_account()}
      disabled={signOutMutation.isPending}
      onPress={() => signOutMutation.mutate()}
    />
  );

  if (profileIncomplete) {
    return (
      <YouStep
        steps={steps}
        flow={pendingInviteId ? "joiner" : "owner"}
        footer={differentAccount}
      />
    );
  }

  if (pendingInviteId) {
    return (
      <JoinInviteStep
        inviteId={pendingInviteId}
        onDismiss={() => void dismissInvitation()}
        footer={differentAccount}
      />
    );
  }

  if (existingOrganization) {
    return (
      <AuthScaffold
        testID="onboardingScreen"
        subtitle={m.onboarding_workspace_description()}
        footer={differentAccount}
      >
        <Button
          testID="onboardingActivateWorkspace"
          disabled={activateMutation.isPending}
          onPress={() => activateMutation.mutate(existingOrganization.id)}
        >
          <Text>{m.mobile_onboarding_open_workspace({ name: existingOrganization.name })}</Text>
        </Button>
        {activateMutation.isError ? (
          <Text className="text-center text-destructive text-sm">
            {m.mobile_onboarding_activate_failed()}
          </Text>
        ) : null}
      </AuthScaffold>
    );
  }

  return <WorkspaceStep steps={steps} footer={differentAccount} />;
}
