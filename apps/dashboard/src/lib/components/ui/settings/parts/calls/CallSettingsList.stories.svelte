<script module lang="ts">
  import type { WorkspaceCallSetting } from "@reintersect/zero/mutations";
  import type { CallSettingsView } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import CallSettingsList from "./CallSettingsList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace calls",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background text-foreground";

  const DEFAULTS = { recap_emails: false, consistency_checks: false };
  const RECAPS_ON = { recap_emails: true, consistency_checks: false };
  const BOTH_ON = { recap_emails: true, consistency_checks: true };
</script>

{#snippet page(view: CallSettingsView, pending?: WorkspaceCallSetting)}
  <div class={FRAME}>
    <SettingsPageShell
      title={m.settings_calls_title()}
      description={m.settings_calls_description()}
    >
      <CallSettingsList
        {view}
        isPending={(setting) => setting === pending}
        onChange={() => undefined}
      />
    </SettingsPageShell>
  </div>
{/snippet}

<Story name="Admin">{@render page({ status: "ready", settings: DEFAULTS, editable: true })}</Story>

<Story name="Admin, recaps on">
  {@render page({ status: "ready", settings: RECAPS_ON, editable: true })}
</Story>

<Story name="Admin, both on">
  {@render page({ status: "ready", settings: BOTH_ON, editable: true })}
</Story>

<Story name="Read-only member">
  {@render page({ status: "ready", settings: BOTH_ON, editable: false })}
</Story>

<Story name="Read-only member, recaps off">
  {@render page({ status: "ready", settings: DEFAULTS, editable: false })}
</Story>

<Story name="Saving">
  {@render page({ status: "ready", settings: DEFAULTS, editable: true }, "recap_emails")}
</Story>

<Story name="Loading">{@render page({ status: "loading" })}</Story>

<Story name="Failed to load">{@render page({ status: "failed" })}</Story>

<Story name="Unavailable">{@render page({ status: "unavailable" })}</Story>
