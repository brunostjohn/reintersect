import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { auth } from "@/lib/auth";

export const useLeaveWorkspace = () => {
  const router = useRouter();

  return useMutation({
    mutationKey: ["leaveActiveWorkspace"],
    mutationFn: async () => {
      const { error } = await auth.organization.setActive({ organizationId: null });
      if (error) throw error;
    },
    onSuccess: () => router.replace("/pick-org"),
    onError: (cause) => {
      captureException(cause);
      Alert.alert(m.billing_signup_switch_workspace_failed());
    },
  });
};
