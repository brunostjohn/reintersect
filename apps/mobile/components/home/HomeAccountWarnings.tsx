import type { LucideIcon } from "lucide-react-native";
import type { IconTone } from "@/components/native/Icon";
import { TRIAL_ENDING_SOON_DAYS } from "@reintersect/backend/schema";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Duration } from "effect";
import * as WebBrowser from "expo-web-browser";
import { CalendarClock, TriangleAlert } from "lucide-react-native";
import { Alert, Linking, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useMe } from "@/hooks/useMe";
import { auth } from "@/lib/auth";
import { DASHBOARD_URL } from "@/lib/constants";

const DAY_MS = Duration.toMillis(Duration.days(1));

interface WarningAction {
  label: string;
  onPress: () => void;
  disabled: boolean;
}

interface WarningBannerProps {
  icon: LucideIcon;
  tone?: IconTone;
  title: string;
  body: string;
  action?: WarningAction;
  testID: string;
}

const WarningBanner = ({ icon, tone, title, body, action, testID }: WarningBannerProps) => (
  <View
    testID={testID}
    className="mx-4 mt-3 flex-row gap-3 rounded-[22px] bg-muted px-4 pt-3.5 pb-3.5"
    style={{ borderCurve: "continuous" }}
  >
    <View className="pt-0.5">
      <Icon icon={icon} size={20} tone={tone} />
    </View>
    <View className="min-w-0 flex-1 gap-0.5">
      <Text className="font-semibold text-subhead">{title}</Text>
      <Text className="text-footnote text-muted-foreground">{body}</Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          disabled={action.disabled}
          onPress={action.onPress}
          className="-mb-3 min-h-11 justify-center self-start active:opacity-60"
        >
          <Text className="font-semibold text-foreground text-subhead">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  </View>
);

const useBillingPortal = () => {
  const { data: session } = auth.useSession();
  const organizationId = session?.session.activeOrganizationId;

  return useMutation({
    mutationFn: async () => {
      if (!organizationId) throw new Error(m.billing_signup_active_org_failed());
      const { url } = await auth.subscription.billingPortal({
        locale: "en",
        referenceId: organizationId,
        customerType: "organization",
        returnUrl: `${DASHBOARD_URL}/settings/workspace/billing`,
        disableRedirect: true,
        fetchOptions: { throw: true },
      });
      if (!url) throw new Error(m.mobile_billing_portal_failed());
      await Linking.openURL(url);
    },
    onError: (error) => {
      captureException(error);
      Alert.alert(m.mobile_billing_portal_failed(), m.common_feedback_try_again_sentence());
    },
  });
};

export const HomeAccountWarnings = () => {
  const { isAdminOrOwner } = useMe();
  const [subscription] = useQuery(queries.orgs.subscriptions());
  const portal = useBillingPortal();
  const trialEnd = subscription?.trialEnd ?? null;
  const trialDays = trialEnd === null ? 0 : Math.ceil((trialEnd - Date.now()) / DAY_MS);

  if (subscription?.status === "past_due") {
    return (
      <WarningBanner
        testID="homePastDueWarning"
        icon={TriangleAlert}
        tone="destructive"
        title={m.sidebar_warnings_past_due_title()}
        body={
          isAdminOrOwner
            ? m.common_feedback_payment_failed_notice()
            : m.sidebar_warnings_past_due_member()
        }
        action={
          isAdminOrOwner
            ? {
                disabled: portal.isPending,
                label: m.sidebar_warnings_past_due_update_payment(),
                onPress: () => portal.mutate(),
              }
            : undefined
        }
      />
    );
  }

  const trialEndingSoon =
    subscription?.status === "trialing" &&
    !subscription.stripeSubscriptionId &&
    trialDays > 0 &&
    trialDays <= TRIAL_ENDING_SOON_DAYS;

  if (!trialEndingSoon) return null;

  const daysLeft = m.sidebar_warnings_trial_days_left({ count: trialDays });

  return (
    <WarningBanner
      testID="homeTrialWarning"
      icon={CalendarClock}
      tone="secondary"
      title={m.sidebar_warnings_trial_title()}
      body={isAdminOrOwner ? daysLeft : `${daysLeft} ${m.sidebar_warnings_trial_contact_admin()}`}
      action={
        isAdminOrOwner
          ? {
              disabled: false,
              label: m.common_actions_start_subscription(),
              onPress: () => {
                void WebBrowser.openBrowserAsync(
                  `${DASHBOARD_URL}/settings/workspace/billing/subscribe`,
                ).catch(captureException);
              },
            }
          : undefined
      }
    />
  );
};
