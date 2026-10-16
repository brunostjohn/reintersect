<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    AppInstallKind,
    AppInstallRequest,
    ConfigIssue,
    ConfigObject,
    ConsentPending,
    ConsentWorkspace,
  } from "./types";
  import Lock from "@lucide/svelte/icons/lock";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Option } from "effect";
  import IntegrationPropsFields from "$lib/components/editor/integrations/IntegrationPropsFields.svelte";
  import AccessSummary from "./AccessSummary.svelte";
  import ConsentFooter from "./ConsentFooter.svelte";
  import ConsentHeader from "./ConsentHeader.svelte";
  import { ConfigDraftState } from "./configDraft.svelte";
  import ExistingInstallNotice from "./ExistingInstallNotice.svelte";
  import InstallKindChoice from "./InstallKindChoice.svelte";
  import { INSTALL_CONFIG_ID_PREFIX, installConfigFormOf } from "./installConfig";

  interface Props {
    request: AppInstallRequest;
    workspace: ConsentWorkspace;
    pending: ConsentPending | undefined;
    serverIssues: ReadonlyArray<ConfigIssue>;
    picker?: Snippet;
    onkindchange: (kind: AppInstallKind) => void;
    onapprove: (config: ConfigObject) => void;
    ondecline: () => void;
  }

  const {
    request,
    workspace,
    pending,
    serverIssues,
    picker,
    onkindchange,
    onapprove,
    ondecline,
  }: Props = $props();

  const accessHeadingId = $props.id();
  const appName = $derived(request.app.name);
  const config = new ConfigDraftState({
    form: () =>
      installConfigFormOf({
        schema: request.installConfig,
        configuredKeys: request.configuredKeys,
      }),
    serverIssues: () => serverIssues,
    appName: () => appName,
  });

  const approveLabel = $derived.by(() => {
    if (request.existing !== null) return m.apps_install_approve_update();
    if (request.kind === "dev") return m.apps_install_approve_dev();

    return m.apps_install_approve_workspace({ app: appName });
  });

  const approve = (event: SubmitEvent) => {
    event.preventDefault();

    const submitted = config.submit();

    if (Option.isSome(submitted)) onapprove(submitted.value);
  };
</script>

<form class="flex flex-col gap-8" novalidate onsubmit={approve}>
  <ConsentHeader
    app={request.app}
    {workspace}
    title={request.kind === "dev"
      ? m.apps_install_title_dev({ app: appName })
      : m.apps_install_title_workspace({ app: appName, workspace: workspace.name })}
  >
    <p class="text-sm text-muted-foreground">
      {request.app.sameWorkspace
        ? m.apps_install_made_here()
        : m.apps_install_made_by({ publisher: request.app.publisherName })}
    </p>
    {#if request.app.description}
      <p class="max-w-prose text-pretty text-sm">{request.app.description}</p>
    {/if}
    {#if request.kind === "dev"}
      <p class="text-pretty text-sm text-muted-foreground">
        {m.apps_install_dev_summary({ workspace: workspace.name })}
      </p>
    {/if}
  </ConsentHeader>

  {@render picker?.()}

  {#if request.devInstallAvailable}
    <InstallKindChoice
      kind={request.kind}
      workspaceName={workspace.name}
      disabled={pending !== undefined}
      onchange={onkindchange}
    />
  {/if}

  {#if request.existing}
    <ExistingInstallNotice {appName} kind={request.kind} existing={request.existing} />
  {/if}

  <section aria-labelledby={accessHeadingId} class="flex flex-col gap-3">
    <h2 id={accessHeadingId} class="text-sm font-medium">
      {m.apps_install_access_heading({ app: appName })}
    </h2>
    <AccessSummary {appName} access={request.access} />
  </section>

  {#if request.canApprove}
    {#if config.hasSettings}
      <section class="flex flex-col gap-4" aria-labelledby="{accessHeadingId}-settings">
        <div class="flex flex-col gap-1">
          <h2 id="{accessHeadingId}-settings" class="text-sm font-medium">
            {m.apps_install_config_heading()}
          </h2>
          <p class="text-pretty text-[13px] text-muted-foreground">
            {m.apps_install_config_hint({ app: appName })}
          </p>
        </div>
        <div class="rounded-xl border bg-background p-4">
          <IntegrationPropsFields
            idPrefix={INSTALL_CONFIG_ID_PREFIX}
            fields={config.form.fields}
            unsupported={config.form.unsupported}
            values={config.values}
            issues={config.fieldLines}
            disabled={pending !== undefined}
            onchange={config.set}
          />
        </div>
        {#each config.formLines as line (line)}
          <p role="alert" class="text-[13px] text-destructive">{line}</p>
        {/each}
      </section>
    {/if}

    <ConsentFooter
      note={m.apps_install_return_note({ origin: request.redirectOrigin })}
      {approveLabel}
      approvingLabel={m.apps_install_approving()}
      declineLabel={m.common_actions_cancel()}
      decliningLabel={m.apps_install_cancelling()}
      {pending}
      {ondecline}
    />
  {:else}
    <div class="flex flex-col items-start gap-4 rounded-xl border bg-muted/40 p-4" role="status">
      <div class="flex gap-3">
        <span class="flex h-[1lh] shrink-0 items-center text-sm">
          <Lock class="size-4 text-muted-foreground" aria-hidden="true" />
        </span>
        <div class="flex flex-col gap-1">
          <p class="text-sm font-medium">
            {request.kind === "dev"
              ? m.apps_install_dev_not_permitted({ app: appName })
              : m.apps_install_ask_admin_title({ app: appName })}
          </p>
          {#if request.kind === "workspace"}
            <p class="text-pretty text-[13px] text-muted-foreground">
              {m.apps_install_ask_admin_body({ app: appName, workspace: workspace.name })}
            </p>
          {/if}
        </div>
      </div>
      <Button type="button" variant="outline" disabled={pending !== undefined} onclick={ondecline}>
        {m.apps_install_go_back({ origin: request.redirectOrigin })}
      </Button>
    </div>
  {/if}
</form>
