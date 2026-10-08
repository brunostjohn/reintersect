import type { LimitScheduleDraft } from "@/components/settings/agents/limitSchedule";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { sendMinuteOfDay } from "@reintersect/effect/clientUtils";
import { mutators, queries } from "@reintersect/zero";
import { Option } from "effect";
import { useEffect, useState } from "react";
import { settleSettingMutation } from "@/components/settings/agents/circleAgentModels";
import {
  LimitScheduleAccounts,
  LimitScheduleDays,
  LimitScheduleStatusList,
} from "@/components/settings/agents/LimitScheduleControls";
import {
  eligibleProviders,
  minuteLabel,
  RESET_TIME_OPTIONS,
  scheduleDraft,
} from "@/components/settings/agents/limitSchedule";
import { GroupedSwitchRow } from "@/components/settings/GroupedRows";
import { SettingsMessageRow, SettingsValueRow } from "@/components/settings/SettingsControls";
import {
  SettingsCard,
  SettingsRowDivider,
  SettingsSectionLabel,
} from "@/components/settings/SettingsScaffold";

const sendLine = (resetMinute: number) => {
  const send = sendMinuteOfDay(resetMinute);
  return send.dayBefore
    ? m.settings_agents_limits_sends_at_day_before({ time: minuteLabel(send.minute) })
    : m.settings_agents_limits_sends_at({ time: minuteLabel(send.minute) });
};

const useNow = () => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
};

const LimitScheduleSection = ({ onRetry }: { onRetry: () => void }) => {
  const z = useZero();
  const now = useNow();
  const [records, recordsDetails] = useQuery(queries.ai.modelProviders({}));
  const [schedule, scheduleDetails] = useQuery(queries.ai.limitSchedule({}));
  const eligible = eligibleProviders(records);
  const draft = scheduleDraft({
    schedule: Option.fromNullable(schedule),
    eligible,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  const loading =
    (records.length === 0 && recordsDetails.type === "unknown") ||
    (schedule === undefined && scheduleDetails.type === "unknown");

  if (loading || eligible.length === 0) return null;

  const save = (next: LimitScheduleDraft) =>
    settleSettingMutation(z.mutate(mutators.ai.setLimitSchedule(next)));

  return (
    <>
      <SettingsSectionLabel>{m.settings_agents_limits_heading()}</SettingsSectionLabel>
      <SettingsCard>
        {scheduleDetails.type === "error" ? (
          <SettingsMessageRow
            tone="destructive"
            title={m.settings_agents_limits_load_failed()}
            actionLabel={m.common_actions_retry()}
            onAction={onRetry}
          />
        ) : (
          <>
            <GroupedSwitchRow
              testID="limitScheduleSwitch"
              label={m.settings_agents_limits_label()}
              subtitle={m.settings_agents_limits_description()}
              value={draft.enabled}
              onValueChange={(enabled) => save({ ...draft, enabled })}
            />
            {draft.enabled ? (
              <>
                <SettingsRowDivider inset="none" />
                <SettingsValueRow
                  testID="limitScheduleReset"
                  label={m.settings_agents_limits_reset_label()}
                  description={sendLine(draft.resetMinute)}
                  value={String(draft.resetMinute)}
                  options={RESET_TIME_OPTIONS.map((minute) => ({
                    value: String(minute),
                    label: minuteLabel(minute),
                  }))}
                  onChange={(value) => save({ ...draft, resetMinute: Number(value) })}
                />
                <SettingsRowDivider inset="none" />
                <LimitScheduleDays draft={draft} onChange={save} />
                {eligible.length > 1 ? (
                  <>
                    <SettingsRowDivider inset="none" />
                    <LimitScheduleAccounts draft={draft} eligible={eligible} onChange={save} />
                  </>
                ) : null}
                <LimitScheduleStatusList
                  records={records.filter((record) => draft.providers.includes(record.provider))}
                  now={now}
                />
              </>
            ) : null}
          </>
        )}
      </SettingsCard>
    </>
  );
};

export const LimitScheduleSetting = () => {
  const [retry, setRetry] = useState(0);
  return <LimitScheduleSection key={retry} onRetry={() => setRetry((current) => current + 1)} />;
};
