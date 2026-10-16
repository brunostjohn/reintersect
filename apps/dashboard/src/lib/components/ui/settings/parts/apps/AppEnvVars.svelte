<script lang="ts">
  import type {
    AppDetail,
    AppEnvironmentName,
    AppEnvVar,
    AppEnvVarDraft,
    AppRuntimeWarning,
    SetAppEnvVarResult,
  } from "./types";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { createMutation, createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Array, Effect, Option, Redacted } from "effect";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import { AppsRPCClient, eq } from "$lib/effect";
  import AppEnvVarDeleteDialog from "./AppEnvVarDeleteDialog.svelte";
  import AppEnvVarDialog from "./AppEnvVarDialog.svelte";
  import { appsFailureLine } from "./appFailures";
  import { ENVIRONMENT_LABELS, formatAppDate } from "./appLabels";
  import { appManifestSummary, currentAppVersion, missingRequiredEnv } from "./appManifest";
  import { appEnvVarsQueryKey, appEnvVarsQueryOptions } from "./appsQueries";
  import RuntimeWarningNotice from "./RuntimeWarningNotice.svelte";

  interface Editor {
    readonly environment: AppEnvironmentName;
    readonly replacing?: { readonly key: string; readonly secret: boolean };
    readonly presetKey?: string;
  }

  const ENVIRONMENTS = ["production", "preview"] as const;

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  const queryClient = useQueryClient();
  const envVarsQuery = createQuery(() => appEnvVarsQueryOptions(app.id));

  let editor = $state<Editor | null>(null);
  let deleting = $state<AppEnvVar | null>(null);
  let warning = $state<AppRuntimeWarning | null>(null);

  const readOnly = $derived(app.archivedAt !== null);
  const variables = $derived(envVarsQuery.data ?? []);
  const manifest = $derived(
    currentAppVersion(app.versions).pipe(Option.flatMap(appManifestSummary)),
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: appEnvVarsQueryKey(app.id) });

  const save = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({
        environment,
        draft,
      }: {
        environment: AppEnvironmentName;
        draft: AppEnvVarDraft;
      }) {
        const client = yield* AppsRPCClient;

        return yield* client.SetAppEnvVar({
          appId: app.id,
          environment,
          key: draft.key,
          value: Redacted.make(draft.value),
          secret: draft.secret,
        });
      }),
      onSuccess: (saved: SetAppEnvVarResult) => {
        editor = null;
        warning = saved.runtimeWarning ?? null;
        void refresh();
      },
    }),
  );

  const saveFailure = $derived(
    save.isError ? appsFailureLine(save.error, m.apps_env_save_failed()) : null,
  );

  const variablesIn = (environment: AppEnvironmentName) =>
    Array.filter(variables, (variable) => variable.environment === environment);

  const missingIn = (environment: AppEnvironmentName) =>
    Option.match(manifest, {
      onNone: () => [],
      onSome: (summary) =>
        missingRequiredEnv(summary, new Set(variablesIn(environment).map(({ key }) => key))),
    });

  const openEditor = (next: Editor) => {
    save.reset();
    editor = next;
  };
</script>

{#if warning}
  <div class="mb-4"><RuntimeWarningNotice {warning} /></div>
{/if}

<div class="space-y-6">
  {#each ENVIRONMENTS as environment (environment)}
    {@const rows = variablesIn(environment)}
    {@const missing = envVarsQuery.isSuccess ? missingIn(environment) : []}
    <IntegrationSection
      title={ENVIRONMENT_LABELS[environment]()}
      description={environment === "production"
        ? m.apps_env_production_description()
        : m.apps_env_preview_description()}
    >
      {#snippet aside()}
        {#if !readOnly}
          <Button
            variant="outline"
            class="h-8 rounded-full px-3 text-[13px]"
            disabled={!envVarsQuery.isSuccess}
            onclick={() => openEditor({ environment })}
          >
            <Plus class="size-3.5" aria-hidden="true" />
            {m.apps_env_add()}
          </Button>
        {/if}
      {/snippet}

      {#if envVarsQuery.isError}
        <div class="flex flex-col items-start gap-3 px-4 py-4">
          <p class="text-[13px] text-muted-foreground" role="alert">
            {appsFailureLine(envVarsQuery.error, m.apps_env_load_failed())}
          </p>
          <Button
            variant="outline"
            class="h-8 rounded-full px-3 text-[13px]"
            onclick={() => void envVarsQuery.refetch()}
          >
            {m.common_actions_try_again()}
          </Button>
        </div>
      {:else if envVarsQuery.isPending}
        <div class="space-y-2 px-4 py-4" role="status" aria-label={m.apps_env_loading()}>
          <Skeleton class="h-4 w-40" />
          <Skeleton class="h-3 w-28" />
        </div>
      {:else}
        {#if missing.length > 0}
          <div class="border-b border-muted-foreground/20 bg-muted/30 px-4 py-3">
            <p class="text-[13px] text-muted-foreground">{m.apps_env_missing_required()}</p>
            <div class="mt-2 flex flex-wrap gap-1.5">
              {#each missing as variable (variable.key)}
                <Button
                  variant="outline"
                  class="h-7 rounded-full px-2.5 font-mono text-xs"
                  disabled={readOnly}
                  aria-label={m.apps_env_add_missing({ key: variable.key })}
                  onclick={() =>
                    openEditor({ environment, presetKey: variable.key })}
                >
                  <Plus class="size-3" aria-hidden="true" />
                  {variable.key}
                </Button>
              {/each}
            </div>
          </div>
        {/if}
        {#if rows.length === 0}
          <p class="px-4 py-4 text-[13px] text-muted-foreground">{m.apps_env_empty()}</p>
        {:else}
          <ul class="divide-y divide-muted-foreground/20">
            {#each rows as variable (variable.key)}
              <li class="flex items-center gap-3 px-4 py-3">
                <div class="min-w-0 flex-1">
                  <code class="block truncate font-mono text-[13px] font-medium"
                    >{variable.key}</code
                  >
                  <p class="mt-0.5 text-xs text-muted-foreground">
                    {variable.secret ? m.apps_env_secret_tag() : m.apps_env_plain_tag()}
                    <span aria-hidden="true">·</span>
                    {m.apps_env_updated({ date: formatAppDate(variable.updatedAt) })}
                  </p>
                </div>
                {#if !readOnly}
                  <Button
                    size="icon"
                    variant="ghost"
                    class="size-8 shrink-0"
                    aria-label={m.apps_env_replace_label({ key: variable.key })}
                    onclick={() =>
                      openEditor({
                        environment,
                        replacing: { key: variable.key, secret: variable.secret },
                      })}
                  >
                    <Pencil class="size-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    class="size-8 shrink-0"
                    aria-label={m.apps_env_delete_label({ key: variable.key })}
                    onclick={() => (deleting = variable)}
                  >
                    <Trash class="size-3.5" aria-hidden="true" />
                  </Button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
    </IntegrationSection>
  {/each}
</div>

{#if editor}
  <AppEnvVarDialog
    environment={editor.environment}
    replacing={editor.replacing}
    presetKey={editor.presetKey}
    pending={save.isPending}
    failure={saveFailure}
    onOpenChange={(open) => {
      if (!open) editor = null;
    }}
    onSave={(draft) => {
      if (editor) save.mutate({ environment: editor.environment, draft });
    }}
  />
{/if}

{#if deleting}
  <AppEnvVarDeleteDialog
    appId={app.id}
    variable={deleting}
    onClose={() => (deleting = null)}
    onDeleted={() => {
      deleting = null;
      void refresh();
    }}
  />
{/if}
