import type { ModelProvider } from "@reintersect/database";
import type { LimitScheduleDraft, WarmupStatus } from "@/components/settings/agents/limitSchedule";
import type { ProviderAccountRecord } from "@/components/settings/agents/providerAccounts";
import { m } from "@reintersect/copy/messages";
import { Checkbox, cn, Text } from "@reintersect/ui-react-native";
import { Array, Match, Option } from "effect";
import { Pressable, View } from "react-native";
import { BrandLogo, MODEL_PROVIDER_BRANDS } from "@/components/brand/BrandLogo";
import {
  toggleProvider,
  toggleWeekday,
  WEEKDAY_ORDER,
  warmupStatus,
  weekdayLabel,
} from "@/components/settings/agents/limitSchedule";
import {
  accountClock,
  accountIdentity,
  providerName,
} from "@/components/settings/agents/providerAccounts";
import { SettingsRowDivider } from "@/components/settings/SettingsScaffold";
import { haptics } from "@/lib/haptics";

interface DraftControlProps {
  draft: LimitScheduleDraft;
  onChange: (draft: LimitScheduleDraft) => void;
}

const apply = (next: Option.Option<LimitScheduleDraft>, onChange: DraftControlProps["onChange"]) =>
  Option.match(next, {
    onNone: () => haptics.error(),
    onSome: (draft) => {
      haptics.select();
      onChange(draft);
    },
  });

export const LimitScheduleDays = ({ draft, onChange }: DraftControlProps) => (
  <View className="gap-3 px-4 py-3.5">
    <Text className="font-medium text-sm">{m.settings_agents_limits_days_label()}</Text>
    <View className="flex-row flex-wrap gap-1">
      {WEEKDAY_ORDER.map((weekday) => {
        const on = draft.weekdays.includes(weekday);
        return (
          <Pressable
            key={weekday}
            testID={`limitScheduleDay-${weekday}`}
            accessibilityRole="checkbox"
            accessibilityLabel={weekdayLabel(weekday, "long")}
            accessibilityState={{ checked: on }}
            onPress={() => apply(toggleWeekday(draft, weekday), onChange)}
            className={cn(
              "size-9 items-center justify-center rounded-full",
              on ? "bg-primary active:opacity-80" : "active:bg-muted",
            )}
          >
            <Text
              className={cn(
                "text-[13px]",
                on ? "text-primary-foreground" : "text-muted-foreground",
              )}
            >
              {weekdayLabel(weekday, "narrow")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  </View>
);

interface LimitScheduleAccountsProps extends DraftControlProps {
  eligible: readonly ModelProvider[];
}

export const LimitScheduleAccounts = ({
  draft,
  eligible,
  onChange,
}: LimitScheduleAccountsProps) => (
  <View className="gap-3 px-4 py-3.5">
    <Text className="font-medium text-sm">{m.settings_agents_limits_providers_label()}</Text>
    <View className="flex-row flex-wrap gap-x-5 gap-y-2">
      {eligible.map((provider) => {
        const checked = draft.providers.includes(provider);
        return (
          <Pressable
            key={provider}
            accessibilityRole="checkbox"
            accessibilityLabel={providerName(provider)}
            accessibilityState={{ checked }}
            onPress={() => apply(toggleProvider(draft, eligible, provider), onChange)}
            className="min-h-9 flex-row items-center gap-2 active:opacity-60"
          >
            <View pointerEvents="none">
              <Checkbox checked={checked} onCheckedChange={() => undefined} />
            </View>
            <BrandLogo name={MODEL_PROVIDER_BRANDS[provider]} size={14} />
            <Text className="text-sm">{providerName(provider)}</Text>
          </Pressable>
        );
      })}
    </View>
  </View>
);

const describe = (status: WarmupStatus, now: number) => {
  const clock = (at: number) => accountClock(at, now);
  return Match.value(status).pipe(
    Match.discriminatorsExhaustive("kind")({
      started: ({ at, resetsAt }) =>
        m.settings_agents_limits_status_started({
          startedAt: clock(at),
          resetsAt: clock(resetsAt),
        }),
      alreadyRunning: () => m.settings_agents_limits_status_already_running(),
      needsReconnect: () => m.settings_agents_limits_status_needs_reconnect(),
      limited: () => m.settings_agents_limits_status_limited(),
      noWindow: () => m.settings_agents_limits_status_no_window(),
      unverified: ({ at }) => m.settings_agents_limits_status_unverified({ sentAt: clock(at) }),
      failed: ({ at }) => m.settings_agents_limits_status_failed({ sentAt: clock(at) }),
      missed: ({ at }) => m.settings_agents_limits_status_missed({ plannedAt: clock(at) }),
    }),
  );
};

interface LimitScheduleStatusListProps {
  records: readonly ProviderAccountRecord[];
  now: number;
}

export const LimitScheduleStatusList = ({ records, now }: LimitScheduleStatusListProps) => {
  const lines = Array.filterMap(records, (record) =>
    warmupStatus(record, now).pipe(
      Option.map((status) => ({
        record,
        identity: accountIdentity(record),
        text: describe(status, now),
        alert: status.kind === "needsReconnect" || status.kind === "failed",
      })),
    ),
  );

  if (lines.length === 0) return null;
  return (
    <>
      <SettingsRowDivider inset="none" />
      <View testID="limitScheduleStatuses" className="gap-2.5 px-4 py-3.5">
        {lines.map((line) => (
          <View key={line.record.id} className="flex-row items-start gap-3">
            <View className="h-5 justify-center">
              <BrandLogo name={MODEL_PROVIDER_BRANDS[line.record.provider]} size={14} />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="text-[13px] leading-5">
                {line.identity.accountName}
                {line.identity.kindLabel ? (
                  <Text className="text-[13px] text-muted-foreground leading-5">
                    {` ${line.identity.kindLabel}`}
                  </Text>
                ) : null}
              </Text>
              <Text
                className={cn(
                  "text-[13px] leading-5",
                  line.alert ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {line.text}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </>
  );
};
