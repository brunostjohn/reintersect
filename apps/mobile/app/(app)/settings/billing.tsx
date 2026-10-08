import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { SquareArrowOutUpRight } from "lucide-react-native";
import { ActivityIndicator, Alert, Linking } from "react-native";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { BillingPlanCard } from "@/components/settings/BillingPlanCard";
import { GroupedMessage } from "@/components/settings/GroupedRows";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";
import { auth } from "@/lib/auth";
import { DASHBOARD_URL } from "@/lib/constants";

export default function BillingSettingsScreen() {
  const { isAdminOrOwner } = useMe();
  const [subscription] = useQuery(queries.orgs.subscriptions());
  const canManage =
    subscription?.plan !== "cartographer_partner" && Boolean(subscription?.stripeSubscriptionId);
  const { data: session } = auth.useSession();
  const organizationId = session?.session.activeOrganizationId;

  const portalMutation = useMutation({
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

  return (
    <SettingsScaffold testID="settingsBillingScreen" title={m.mobile_billing_title()}>
      {isAdminOrOwner ? (
        <>
          {subscription ? <BillingPlanCard subscription={subscription} /> : null}
          {canManage ? (
            <InsetGroup className="mt-6" footer={m.mobile_billing_browser_return()}>
              <SettingsItem
                testID="settingsBillingPortalRow"
                title={m.billing_manage_go_to_stripe()}
                tone="label"
                separator={false}
                trailing={
                  portalMutation.isPending ? (
                    <ActivityIndicator size="small" />
                  ) : (
                    <Icon icon={SquareArrowOutUpRight} size={16} tone="secondary" />
                  )
                }
                onPress={portalMutation.isPending ? undefined : () => portalMutation.mutate()}
              />
            </InsetGroup>
          ) : null}
        </>
      ) : (
        <GroupedMessage>{m.mobile_billing_admin_required()}</GroupedMessage>
      )}
    </SettingsScaffold>
  );
}
