import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { CreditCard } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Alert, Linking, View } from "react-native";
import { AuthScaffold } from "@/components/auth/AuthScaffold";
import { AuthTextAction } from "@/components/auth/AuthTextAction";
import { BillingPeriodPicker } from "@/components/auth/BillingPeriodPicker";
import { useLeaveWorkspace } from "@/components/auth/useLeaveWorkspace";
import { useSignOut } from "@/hooks/useSignOut";
import { useTheme } from "@/hooks/useTheme";
import { auth } from "@/lib/auth";
import { DASHBOARD_URL } from "@/lib/constants";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

export default function Subscription() {
  const theme = useTheme();
  const [annual, setAnnual] = useState(true);
  const signOutMutation = useSignOut();
  const leaveWorkspace = useLeaveWorkspace();
  const { data: member, isPending: memberPending } = auth.useActiveMember();
  const canManageBilling = member?.role === "owner" || member?.role === "admin";

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const { data: activeMember, error: memberError } = await auth.organization.getActiveMember();
      if (memberError) throw memberError;
      if (!activeMember?.organizationId) throw new Error(m.billing_signup_active_org_failed());

      const { data: checkout, error } = await auth.subscription.upgrade({
        plan: "cartographer",
        referenceId: activeMember.organizationId,
        customerType: "organization",
        annual,
        successUrl: `${DASHBOARD_URL}/?subscribed=true`,
        cancelUrl: `${DASHBOARD_URL}/auth/no-subscription`,
        disableRedirect: true,
      });
      if (error) throw error;
      if (!checkout?.url) throw new Error(m.billing_signup_subscribe_failed());
      await Linking.openURL(checkout.url);
    },
    onError: (cause) => {
      captureException(cause);
      Alert.alert(m.billing_signup_subscribe_failed(), m.common_feedback_try_again_sentence());
    },
  });

  const busy = signOutMutation.isPending || leaveWorkspace.isPending;

  return (
    <AuthScaffold
      testID="subscriptionScreen"
      icon={CreditCard}
      subtitle={m.auth_no_subscription_intro()}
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
      {memberPending ? <ActivityIndicator /> : null}
      {!memberPending && canManageBilling ? (
        <>
          <BillingPeriodPicker annual={annual} onChange={setAnnual} />
          <View className="items-center gap-1 py-2">
            <Text className="text-center text-headline">{m.billing_plan_cartographer_title()}</Text>
            <Text className="font-bold text-largetitle" style={TABULAR}>
              {annual ? "$100" : "$10"}
              <Text className="font-normal text-body text-muted-foreground">
                {m.billing_plan_per_seat()}
              </Text>
            </Text>
            <Text className="text-center text-subhead text-muted-foreground">
              {m.billing_plan_cartographer_description()}
            </Text>
          </View>
          <View className="gap-3">
            <Button
              variant="brand"
              disabled={checkoutMutation.isPending}
              onPress={() => checkoutMutation.mutate()}
            >
              {checkoutMutation.isPending ? (
                <ActivityIndicator color={theme.brandForeground} />
              ) : null}
              <Text>{m.common_actions_continue()}</Text>
            </Button>
            <Text className="text-center text-muted-foreground text-sm">
              {m.mobile_billing_browser_return()}
            </Text>
          </View>
        </>
      ) : null}
      {!(memberPending || canManageBilling) ? (
        <Text className="text-center text-muted-foreground text-sm">
          {m.mobile_billing_admin_required()}
        </Text>
      ) : null}
    </AuthScaffold>
  );
}
