import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { WifiOff } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { CreateWorkspaceForm } from "@/components/auth/CreateWorkspaceForm";
import { WorkspacePickerList } from "@/components/auth/WorkspacePickerList";
import { EmptyState } from "@/components/EmptyState";
import { PRESENCE_SLOW_MS, presenceFadeIn } from "@/components/native/presenceMotion";
import { useCreateWorkspace } from "@/components/onboarding/useCreateWorkspace";
import { useNativeHeaderOptions } from "@/hooks/useNativeHeaderOptions";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";
import { auth } from "@/lib/auth";
import { haptics } from "@/lib/haptics";

const FILL = { flex: 1 };

export default function PickOrg() {
  const router = useRouter();
  const headerOptions = useNativeHeaderOptions();
  const { data: orgs, error: orgsError, isPending, refetch } = auth.useListOrganizations();
  const { refetch: refetchSession } = auth.useSession();
  const { refetch: refetchMember } = auth.useActiveMember();
  const signOutMutation = useSignOut();
  const workspace = useCreateWorkspace();
  const [creating, setCreating] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const canCreate =
    workspaceName.trim().length > 0 && !workspace.missingInviteCode && !workspace.isPending;
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const [pendingAtOpen] = useState(isPending);
  const arrival = pendingAtOpen ? presenceFadeIn(reduceMotion, PRESENCE_SLOW_MS) : undefined;

  const pickMutation = useMutation({
    mutationKey: ["pickOrganization"],
    mutationFn: async (organizationId: string) => {
      const { error } = await auth.organization.setActive({ organizationId });
      if (error) throw error;
      await Promise.all([refetchSession(), refetchMember()]);
      router.replace("/");
    },
    onSuccess: () => haptics.select(),
    onError: (cause) => {
      captureException(cause);
      Alert.alert(m.mobile_pick_org_switch_failed(), m.common_feedback_try_again_sentence());
    },
  });

  const create = () => workspace.create(workspaceName);

  const body = () => {
    if (creating) {
      return (
        <CreateWorkspaceForm
          workspace={workspace}
          name={workspaceName}
          onNameChange={setWorkspaceName}
          onSubmit={create}
        />
      );
    }
    if (isPending) {
      return (
        <View className="flex-1 items-center justify-center bg-background">
          <ActivityIndicator />
        </View>
      );
    }
    if (orgsError) {
      return (
        <ScrollView className="flex-1 bg-background" contentInsetAdjustmentBehavior="automatic">
          <EmptyState
            icon={WifiOff}
            message={m.mobile_pick_org_load_failed()}
            action={{ label: m.common_actions_retry(), onPress: () => void refetch() }}
          />
        </ScrollView>
      );
    }
    return (
      <Animated.View style={FILL} entering={arrival}>
        <WorkspacePickerList
          workspaces={orgs ?? []}
          pendingId={pickMutation.isPending ? pickMutation.variables : undefined}
          onPick={(organizationId) => pickMutation.mutate(organizationId)}
          onCreate={() => setCreating(true)}
        />
      </Animated.View>
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          ...headerOptions,
          headerLargeTitle: true,
          headerShown: true,
          title: creating ? m.onboarding_workspace_title() : m.mobile_pick_org_title(),
        }}
      />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          hidden={!creating}
          disabled={workspace.isPending}
          onPress={() => setCreating(false)}
        >
          {m.common_actions_cancel()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          hidden={creating}
          disabled={signOutMutation.isPending}
          onPress={() => signOutMutation.mutate()}
        >
          {m.auth_sign_out()}
        </Stack.Toolbar.Button>
        <Stack.Toolbar.Button
          hidden={!creating}
          variant={canCreate ? "prominent" : "plain"}
          tintColor={canCreate ? theme.brand : theme.tertiary}
          disabled={!canCreate}
          onPress={create}
        >
          {m.common_actions_continue()}
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      {body()}
    </>
  );
}
