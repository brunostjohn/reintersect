import type { WorkspaceCallSetting } from "@reintersect/zero/mutations";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedMessage, GroupedSwitchRow } from "@/components/settings/GroupedRows";
import { SettingsMessageRow } from "@/components/settings/SettingsControls";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { useMe } from "@/hooks/useMe";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

const ROWS = [
  {
    setting: "recap_emails",
    label: m.settings_calls_recap_emails_label,
    description: m.settings_calls_recap_emails_description,
  },
  {
    setting: "consistency_checks",
    label: m.settings_calls_consistency_label,
    description: m.settings_calls_consistency_description,
  },
] as const satisfies ReadonlyArray<{
  setting: WorkspaceCallSetting;
  label: () => string;
  description: () => string;
}>;

const CallSettingsBody = () => {
  const z = useZero();
  const { me, isAdminOrOwner } = useMe();
  const [organization, details] = useQuery(queries.orgs.current());

  if (details.type === "error") {
    return (
      <InsetGroup>
        <SettingsMessageRow tone="destructive" title={m.settings_calls_load_failed()} />
      </InsetGroup>
    );
  }
  if (organization === undefined || me === undefined) return null;
  if (!isAdminOrOwner) return <GroupedMessage>{m.settings_calls_read_only()}</GroupedMessage>;

  const values: Record<WorkspaceCallSetting, boolean> = {
    recap_emails: organization.callRecapEmailsToGuests,
    consistency_checks: organization.callConsistencyChecks,
  };

  const change = (setting: WorkspaceCallSetting, enabled: boolean) => {
    haptics.select();
    z.mutate(mutators.org.setCallSetting({ setting, enabled }))
      .server.then((result) => {
        if (result.type === "error")
          showToast({ kind: "error", title: m.settings_calls_save_failed() });
      })
      .catch((error: unknown) => {
        captureException(error);
        showToast({ kind: "error", title: m.settings_calls_save_failed() });
      });
  };

  return (
    <InsetGroup>
      {ROWS.map((row, index) => (
        <GroupedSwitchRow
          key={row.setting}
          testID={`workspaceCallSetting-${row.setting}`}
          label={row.label()}
          subtitle={row.description()}
          value={values[row.setting]}
          separator={index < ROWS.length - 1}
          onValueChange={(enabled) => change(row.setting, enabled)}
        />
      ))}
    </InsetGroup>
  );
};

export const WorkspaceCallSettings = () => {
  const enabled = useCallsEnabled();

  return (
    <SettingsScaffold testID="workspaceCallSettingsScreen" title={m.settings_calls_title()}>
      {enabled ? (
        <CallSettingsBody />
      ) : (
        <GroupedMessage>{m.settings_calls_unavailable()}</GroupedMessage>
      )}
    </SettingsScaffold>
  );
};
