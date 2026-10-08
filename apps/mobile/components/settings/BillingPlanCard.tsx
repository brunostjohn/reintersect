import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { LucideIcon } from "lucide-react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { CalendarClock, Palette, Telescope, TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { SettingsCard } from "@/components/settings/SettingsScaffold";
import { calendarDate } from "@/lib/calendarTime";

type Subscription = NonNullable<QueryResultType<typeof queries.orgs.subscriptions>>;

interface PlanSummary {
  icon: LucideIcon;
  title: string;
  description: string;
  price: string | null;
  perSeat: boolean;
  footer: string | null;
  footerIcon: LucideIcon | null;
}

const DAY_MS = 86_400_000;
const CARTOGRAPHER_ANNUAL_PRICE = 288;
const CARTOGRAPHER_MONTHLY_PRICE = 30;

const USD = new Intl.NumberFormat(undefined, {
  currency: "USD",
  currencyDisplay: "narrowSymbol",
  maximumFractionDigits: 0,
  style: "currency",
});

const dateLabel = (value: number) => calendarDate(value);

const trialDaysRemaining = (trialEnd: number | null | undefined) =>
  trialEnd == null ? 0 : Math.max(0, Math.ceil((trialEnd - Date.now()) / DAY_MS));

const cartographerFooter = (sub: Subscription, annual: boolean) => {
  if (sub.cancelAt != null) {
    const cancelWhen = dateLabel(sub.cancelAt);
    return annual
      ? m.billing_plan_cartographer_billed_annually_canceling({ cancelWhen })
      : m.billing_plan_cartographer_billed_monthly_canceling({ cancelWhen });
  }
  if (sub.periodEnd != null) {
    const nextBillingDate = dateLabel(sub.periodEnd);
    return annual
      ? m.billing_plan_cartographer_billed_annually_next_date({ nextBillingDate })
      : m.billing_plan_cartographer_billed_monthly_next_date({ nextBillingDate });
  }
  return annual
    ? m.billing_plan_cartographer_billed_annually()
    : m.billing_plan_cartographer_billed_monthly();
};

const summarizePlan = (sub: Subscription): PlanSummary | null => {
  const daysRemaining = trialDaysRemaining(sub.trialEnd);
  const annual = sub.billingInterval === "year";

  return Match.value({
    plan: sub.plan,
    trial: sub.status === "trialing" && !sub.stripeSubscriptionId && daysRemaining > 0,
  }).pipe(
    Match.when({ trial: true }, () => ({
      icon: Telescope,
      title: m.billing_plan_trial_title(),
      description: m.billing_plan_trial_description(),
      price: null,
      perSeat: false,
      footer: m.billing_plan_trial_days_remaining({
        count: daysRemaining,
        trialEndDate: dateLabel(sub.trialEnd ?? Date.now()),
      }),
      footerIcon: CalendarClock,
    })),
    Match.when({ plan: "cartographer_partner" }, () => ({
      icon: Palette,
      title: m.billing_plan_atelier_title(),
      description: m.billing_plan_atelier_description(),
      price: m.billing_plan_atelier_price(),
      perSeat: false,
      footer: m.billing_plan_atelier_footer(),
      footerIcon: null,
    })),
    Match.when({ plan: "cartographer" }, () => ({
      icon: Telescope,
      title: m.billing_plan_cartographer_title(),
      description: m.billing_plan_cartographer_description(),
      price: USD.format(annual ? CARTOGRAPHER_ANNUAL_PRICE : CARTOGRAPHER_MONTHLY_PRICE),
      perSeat: true,
      footer: cartographerFooter(sub, annual),
      footerIcon: null,
    })),
    Match.orElse(() => null),
  );
};

const BillingNotice = ({ children }: { children: string }) => (
  <View className="mx-4 mt-6 flex-row gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4">
    <Icon icon={TriangleAlert} size={18} tone="destructive" />
    <Text className="min-w-0 flex-1 font-medium text-sm">{children}</Text>
  </View>
);

export const BillingPlanCard = ({ subscription }: { subscription: Subscription }) => {
  const summary = summarizePlan(subscription);

  return (
    <>
      {subscription.cancelAt == null ? null : (
        <BillingNotice>
          {m.billing_cancelling_notice({ cancelWhen: dateLabel(subscription.cancelAt) })}
        </BillingNotice>
      )}
      {subscription.status === "past_due" ? (
        <BillingNotice>{m.common_feedback_payment_failed_notice()}</BillingNotice>
      ) : null}
      {summary === null ? null : (
        <>
          <View className="h-6" />
          <SettingsCard>
            <View testID="settingsBillingPlanCard" className="gap-3 p-4">
              <View className="flex-row items-center gap-2">
                <Icon icon={summary.icon} size={18} tone="label" />
                <Text className="font-semibold text-[17px]">{summary.title}</Text>
              </View>
              <Text className="text-[13px] text-muted-foreground leading-[18px]">
                {summary.description}
              </Text>
              {summary.price === null ? null : (
                <Text className="font-bold text-[34px] tracking-[-0.8px]">
                  {summary.price}
                  {summary.perSeat ? (
                    <Text className="font-normal text-muted-foreground text-sm tracking-normal">
                      {m.billing_plan_per_seat()}
                    </Text>
                  ) : null}
                </Text>
              )}
              {summary.footer === null ? null : (
                <View className="flex-row items-start gap-2">
                  {summary.footerIcon === null ? null : (
                    <Icon icon={summary.footerIcon} size={16} tone="secondary" />
                  )}
                  <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-[18px]">
                    {summary.footer}
                  </Text>
                </View>
              )}
            </View>
          </SettingsCard>
        </>
      )}
    </>
  );
};
