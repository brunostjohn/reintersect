<script lang="ts">
  import type { AppPublishRequest, PublishProblem } from "./publishTypes";
  import type { ConfigIssue, ConfigObject, ConsentPending, ConsentWorkspace } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleSlash from "@lucide/svelte/icons/circle-slash";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import Lock from "@lucide/svelte/icons/lock";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import { isAppAccessEmpty } from "$lib/components/apps/appAccess";
  import IntegrationPropsFields from "$lib/components/editor/integrations/IntegrationPropsFields.svelte";
  import AccessSummary from "./AccessSummary.svelte";
  import ConsentFooter from "./ConsentFooter.svelte";
  import ConsentHeader from "./ConsentHeader.svelte";
  import { ConfigDraftState } from "./configDraft.svelte";
  import { INSTALL_CONFIG_ID_PREFIX, missingConfigFormOf } from "./installConfig";
  import { publishDecisionNotice, publishSummaryLine } from "./publishCopy";

  interface Props {
    request: AppPublishRequest;
    workspace: ConsentWorkspace;
    pending: ConsentPending | undefined;
    serverIssues: ReadonlyArray<ConfigIssue>;
    problem: PublishProblem | undefined;
    onapprove: (config: ConfigObject | undefined) => void;
    ondecline: () => void;
  }

  const { request, workspace, pending, serverIssues, problem, onapprove, ondecline }: Props =
    $props();

  const headingId = $props.id();
  const appName = $derived(request.app.name);
  const firstPublish = $derived(request.published === null);
  const decision = $derived(publishDecisionNotice(request));
  const config = new ConfigDraftState({
    form: () =>
      missingConfigFormOf({
        schema: request.installConfig,
        configuredKeys: request.configuredKeys,
      }),
    serverIssues: () => serverIssues,
    appName: () => appName,
  });

  const blocked = $derived(request.missingEnv.length > 0);
  const environmentHref = $derived(
    resolve("/(app)/settings/developer/apps/[appId]/environment", { appId: request.app.id }),
  );

  const approve = (event: SubmitEvent) => {
    event.preventDefault();

    if (blocked) return;

    const submitted = config.submit();

    if (Option.isNone(submitted)) return;
    onapprove(config.hasSettings ? submitted.value : undefined);
  };
</script>

{#snippet callout(icon: typeof Lock, text: string, tone: "neutral" | "warning")}
  {@const Icon = icon}
  <div
    class="flex items-start gap-3 rounded-xl border bg-muted/40 p-4"
    role={tone === "warning" ? "alert" : "status"}
  >
    <span class="flex h-[1lh] shrink-0 items-center text-sm">
      <Icon
        class={cn("size-4", tone === "warning" ? "text-warning" : "text-muted-foreground")}
        aria-hidden="true"
      />
    </span>
    <p class="text-pretty text-sm">{text}</p>
  </div>
{/snippet}

<form class="flex flex-col gap-8" novalidate onsubmit={approve}>
  <ConsentHeader
    app={request.app}
    {workspace}
    title={m.apps_install_publish_title({ app: appName, workspace: workspace.name })}
  >
    <p class="max-w-prose text-pretty text-sm text-muted-foreground">
      {publishSummaryLine(request, workspace.name)}
    </p>
    <div>
      <Button
        href={request.version.playgroundUrl}
        target="_blank"
        rel="noopener noreferrer"
        variant="outline"
        size="sm"
      >
        <ExternalLink aria-hidden="true" />
        {m.apps_install_publish_playground()}
      </Button>
    </div>
  </ConsentHeader>

  {#if decision}
    <section class="flex items-start gap-3 rounded-xl border p-4" role="status">
      <span class="flex h-[1lh] shrink-0 items-center text-sm">
        {#if decision.tone === "success"}
          <CircleCheck class="size-5 text-success" aria-hidden="true" />
        {:else}
          <CircleSlash class="size-5 text-muted-foreground" aria-hidden="true" />
        {/if}
      </span>
      <div class="flex flex-col gap-1">
        <h2 class="text-sm font-medium">{decision.title}</h2>
        <p class="text-pretty text-sm text-muted-foreground">{decision.body}</p>
      </div>
    </section>
  {/if}

  {#if firstPublish}
    <section aria-labelledby={headingId} class="flex flex-col gap-3">
      <h2 id={headingId} class="text-sm font-medium">
        {m.apps_install_publish_first_heading({ app: appName })}
      </h2>
      <AccessSummary {appName} access={request.access} />
    </section>
  {:else}
    <section aria-labelledby={headingId} class="flex flex-col gap-3">
      <h2 id={headingId} class="text-sm font-medium">
        {m.apps_install_publish_added_heading({ version: request.version.number })}
      </h2>
      <AccessSummary
        {appName}
        access={request.added}
        blockCatalog={request.access.blocks}
        emptyLine={m.apps_install_publish_added_none()}
      />
    </section>

    {#if !isAppAccessEmpty(request.removed)}
      <section aria-labelledby="{headingId}-removed" class="flex flex-col gap-3">
        <h2 id="{headingId}-removed" class="text-sm font-medium">
          {m.apps_install_publish_removed_heading({ version: request.version.number })}
        </h2>
        <AccessSummary {appName} access={request.removed} />
      </section>
    {/if}

    <details class="group flex flex-col gap-3">
      <summary
        class="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden"
      >
        {m.apps_install_publish_all_heading({ app: appName })}
        <ChevronDown
          class="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <div class="pt-3">
        <AccessSummary {appName} access={request.access} />
      </div>
    </details>
  {/if}

  {#if request.canDecide}
    {#if blocked}
      <section
        class="flex flex-col items-start gap-3 rounded-xl border bg-muted/40 p-4"
        role="alert"
      >
        <div class="flex gap-3">
          <span class="flex h-[1lh] shrink-0 items-center text-sm">
            <KeyRound class="size-4 text-warning" aria-hidden="true" />
          </span>
          <div class="flex flex-col gap-1">
            <h2 class="text-sm font-medium">{m.apps_install_publish_env_title()}</h2>
            <p class="text-pretty text-sm text-muted-foreground">
              {m.apps_install_publish_env_body({
                app: appName,
                count: request.missingEnv.length,
                keys: request.missingEnv.join(", "),
              })}
            </p>
          </div>
        </div>
        <Button href={environmentHref} variant="outline" size="sm">
          {m.apps_install_publish_env_link()}
        </Button>
      </section>
    {/if}

    {#if problem?._tag === "blocked"}
      {@render callout(
        TriangleAlert,
        m.apps_install_publish_blocked_manifest({ reason: problem.message }),
        "warning",
      )}
    {:else if problem?._tag === "suspended"}
      {@render callout(TriangleAlert, m.apps_install_publish_suspended({ app: appName }), "warning")}
    {/if}

    {#if config.hasSettings}
      <section class="flex flex-col gap-4" aria-labelledby="{headingId}-settings">
        <div class="flex flex-col gap-1">
          <h2 id="{headingId}-settings" class="text-sm font-medium">
            {m.apps_install_publish_config_heading({ workspace: workspace.name })}
          </h2>
          <p class="text-pretty text-[13px] text-muted-foreground">
            {m.apps_install_publish_config_hint({ app: appName })}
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
      note={m.apps_install_publish_note({
        version: request.version.number,
        workspace: workspace.name,
      })}
      approveLabel={m.apps_install_publish_approve()}
      approvingLabel={m.apps_install_publish_approving()}
      declineLabel={m.apps_install_publish_decline()}
      decliningLabel={m.apps_install_publish_declining()}
      {pending}
      approveDisabled={blocked}
      {ondecline}
    />
  {:else if request.status === "pending"}
    {@render callout(Lock, m.apps_install_publish_waiting({ workspace: workspace.name }), "neutral")}
  {/if}
</form>
