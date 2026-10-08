import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { WifiOff } from "lucide-react-native";
import { ActivityIndicator, View } from "react-native";
import { AuthScaffold } from "@/components/auth/AuthScaffold";
import { AuthTextAction } from "@/components/auth/AuthTextAction";
import { useLeaveWorkspace } from "@/components/auth/useLeaveWorkspace";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";

const SUBSCRIPTION_QUERY_KEY = ["subscription"];

export default function SubscriptionError() {
  const theme = useTheme();
  const queryClient = useQueryClient();
  const signOutMutation = useSignOut();
  const leaveWorkspace = useLeaveWorkspace();
  const retrying = useIsFetching({ queryKey: SUBSCRIPTION_QUERY_KEY }) > 0;
  const busy = signOutMutation.isPending || leaveWorkspace.isPending;

  return (
    <AuthScaffold
      testID="subscriptionErrorScreen"
      icon={WifiOff}
      subtitle={m.mobile_billing_status_failed()}
      footer={
        <View className="w-full">
          <AuthTextAction
            label={m.billing_signup_switch_workspace()}
            disabled={busy}
            onPress={() => leaveWorkspace.mutate()}
          />
          <AuthTextAction
            label={m.auth_sign_out()}
            disabled={busy}
            onPress={() => signOutMutation.mutate()}
          />
        </View>
      }
    >
      <Button
        variant="brand"
        disabled={retrying}
        onPress={() =>
          void queryClient.refetchQueries({ queryKey: SUBSCRIPTION_QUERY_KEY, type: "active" })
        }
      >
        {retrying ? <ActivityIndicator color={theme.brandForeground} /> : null}
        <Text>{m.common_actions_retry()}</Text>
      </Button>
    </AuthScaffold>
  );
}
