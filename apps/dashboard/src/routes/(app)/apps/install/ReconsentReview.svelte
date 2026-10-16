<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AppReconsentRequest, ConfigIssue, ConfigObject, ConsentWorkspace } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import IntegrationPropsFields from "$lib/components/editor/integrations/IntegrationPropsFields.svelte";
  import AccessSummary from "./AccessSummary.svelte";
  import ConsentFooter from "./ConsentFooter.svelte";
  import ConsentHeader from "./ConsentHeader.svelte";
  import { ConfigDraftState } from "./configDraft.svelte";
  import { INSTALL_CONFIG_ID_PREFIX, missingConfigFormOf } from "./installConfig";

  interface Props {
    request: AppReconsentRequest;
    workspace: ConsentWorkspace;
    approving: boolean;
    serverIssues: ReadonlyArray<ConfigIssue>;
    picker?: Snippet;
    onapprove: (config: ConfigObject | undefined) => void;
    ondecline: () => void;
  }

  const { request, workspace, approving, serverIssues, picker, onapprove, ondecline }: Props =
    $props();

  const headingId = $props.id();
  const appName = $derived(request.app.name);
  const config = new ConfigDraftState({
    form: () =>
      missingConfigFormOf({
        schema: request.installConfig,
        configuredKeys: request.configuredKeys,
      }),
    serverIssues: () => serverIssues,
    appName: () => appName,
  });

  const approve = (event: SubmitEvent) => {
    event.preventDefault();

    const submitted = config.submit();

    if (Option.isNone(submitted)) return;
    onapprove(config.hasSettings ? submitted.value : undefined);
  };
</script>

<form class="flex flex-col gap-8" novalidate onsubmit={approve}>
  <ConsentHeader
    app={request.app}
    {workspace}
    title={m.apps_install_reconsent_title({ app: appName })}
  >
    <p class="max-w-prose text-pretty text-sm text-muted-foreground">
      {m.apps_install_reconsent_summary({
        app: appName,
        workspace: workspace.name,
        current: request.currentVersion.number,
        next: request.version.number,
      })}
    </p>
  </ConsentHeader>

  {@render picker?.()}

  <section aria-labelledby={headingId} class="flex flex-col gap-3">
    <h2 id={headingId} class="text-sm font-medium">
      {m.apps_install_reconsent_added_heading({ version: request.version.number })}
    </h2>
    <AccessSummary
      {appName}
      access={request.added}
      blockCatalog={request.access.blocks}
      emptyLine={m.apps_install_reconsent_added_none()}
    />
  </section>

  <details class="group flex flex-col gap-3">
    <summary
      class="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden"
    >
      {m.apps_install_reconsent_all_heading({ app: appName })}
      <ChevronDown
        class="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </summary>
    <div class="pt-3">
      <AccessSummary {appName} access={request.access} />
    </div>
  </details>

  {#if request.canApprove}
    {#if config.hasSettings}
      <section class="flex flex-col gap-4" aria-labelledby="{headingId}-settings">
        <div class="flex flex-col gap-1">
          <h2 id="{headingId}-settings" class="text-sm font-medium">
            {m.apps_install_reconsent_config_heading()}
          </h2>
          <p class="text-pretty text-[13px] text-muted-foreground">
            {m.apps_install_reconsent_config_hint({ version: request.version.number })}
          </p>
        </div>
        <div class="rounded-xl border bg-background p-4">
          <IntegrationPropsFields
            idPrefix={INSTALL_CONFIG_ID_PREFIX}
            fields={config.form.fields}
            unsupported={config.form.unsupported}
            values={config.values}
            issues={config.fieldLines}
            disabled={approving}
            onchange={config.set}
          />
        </div>
        {#each config.formLines as line (line)}
          <p role="alert" class="text-[13px] text-destructive">{line}</p>
        {/each}
      </section>
    {/if}

    <ConsentFooter
      approveLabel={m.apps_install_reconsent_approve()}
      approvingLabel={m.apps_install_reconsent_approving()}
      declineLabel={m.common_actions_not_now()}
      pending={approving ? "approve" : undefined}
      {ondecline}
    />
  {:else}
    <div class="flex flex-col items-start gap-4 rounded-xl border bg-muted/40 p-4" role="status">
      <div class="flex gap-3">
        <span class="flex h-[1lh] shrink-0 items-center text-sm">
          <Lock class="size-4 text-muted-foreground" aria-hidden="true" />
        </span>
        <p class="text-sm font-medium">
          {m.apps_install_reconsent_ask_admin({ workspace: workspace.name })}
        </p>
      </div>
      <Button href={resolve("/(app)/settings/workspace/integrations")} variant="outline">
        {m.apps_install_go_to_integrations()}
      </Button>
    </div>
  {/if}
</form>
