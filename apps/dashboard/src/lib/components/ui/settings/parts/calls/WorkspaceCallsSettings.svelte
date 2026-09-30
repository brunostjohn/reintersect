<script lang="ts">
  import type { CallSettingsView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { mutators, queries } from "@reintersect/zero";
  import { useCallsFlag } from "$lib/components/calls/useCallsFlag.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";
  import CallSettingsList from "./CallSettingsList.svelte";

  const callsFlag = useCallsFlag();
  const orgPermissions = useOrgPermissions();
  const orgQuery = useZeroQuery(() => (callsFlag.flagValue ? queries.orgs.current() : undefined));
  const setCallSetting = useZeroMutation(() => ({
    mutator: mutators.org.setCallSetting,
    errorMessage: m.settings_calls_save_failed(),
    key: ({ setting }) => setting,
  }));

  const organization = $derived(orgQuery.current);
  const view = $derived.by<CallSettingsView>(() => {
    if (!callsFlag.flagResolved) return { status: "loading" };
    if (!callsFlag.flagValue) return { status: "unavailable" };
    if (orgQuery.error) return { status: "failed" };
    if (organization === undefined || orgPermissions.role === undefined) {
      return { status: "loading" };
    }

    return {
      status: "ready",
      settings: {
        recap_emails: organization.callRecapEmailsToGuests,
        consistency_checks: organization.callConsistencyChecks,
      },
      editable: orgPermissions.hasRole(["admin", "owner"]),
    };
  });
</script>

<SettingsPageShell title={m.settings_calls_title()} description={m.settings_calls_description()}>
  <CallSettingsList
    {view}
    isPending={setCallSetting.isPendingFor}
    onChange={(setting, enabled) => void setCallSetting.mutate({ setting, enabled })}
  />
</SettingsPageShell>
