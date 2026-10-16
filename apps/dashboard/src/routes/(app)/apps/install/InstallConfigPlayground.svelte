<script lang="ts">
  import type { AppInstallRequest, ConfigIssue } from "./types";
  import IntegrationPropsFields from "$lib/components/editor/integrations/IntegrationPropsFields.svelte";
  import { ConfigDraftState } from "./configDraft.svelte";
  import { LAUNCHPAD_REQUEST } from "./consentFixtures";
  import { INSTALL_CONFIG_ID_PREFIX, installConfigFormOf } from "./installConfig";

  interface Props {
    schema: AppInstallRequest["installConfig"];
    configuredKeys?: ReadonlyArray<string>;
    issues?: ReadonlyArray<ConfigIssue>;
    disabled?: boolean;
  }

  const { schema, configuredKeys = [], issues = [], disabled = false }: Props = $props();

  const config = new ConfigDraftState({
    form: () => installConfigFormOf({ schema, configuredKeys }),
    serverIssues: () => issues,
    appName: () => LAUNCHPAD_REQUEST.app.name,
  });
</script>

<div class="mx-auto flex w-full max-w-xl flex-col gap-3">
  {#if config.hasSettings}
    <div class="rounded-xl border bg-background p-4">
      <IntegrationPropsFields
        idPrefix={INSTALL_CONFIG_ID_PREFIX}
        fields={config.form.fields}
        unsupported={config.form.unsupported}
        values={config.values}
        issues={config.fieldLines}
        {disabled}
        onchange={config.set}
      />
    </div>
  {/if}
  {#each config.formLines as line (line)}
    <p role="alert" class="text-[13px] text-destructive">{line}</p>
  {/each}
</div>
