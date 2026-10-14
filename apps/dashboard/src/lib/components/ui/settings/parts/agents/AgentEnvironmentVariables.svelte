<script lang="ts">
  import type {
    AgentEnvironmentVariableRow,
    AgentEnvironmentVariableScope,
  } from "./environmentVariables";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash from "@lucide/svelte/icons/trash-2";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, buttonVariants, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { useZeroQuery } from "$lib/components/zero";
  import { AgentEnvironmentVariablesRPCClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import AgentEnvironmentVariableDialog from "./AgentEnvironmentVariableDialog.svelte";
  import {
    AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE,
    AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE,
    agentEnvironmentVariableFailure,
  } from "./agentEnvironmentVariableErrors";
  import {
    AGENT_ENVIRONMENT_VARIABLE_LIMIT,
    AGENT_ENVIRONMENT_VARIABLE_MASK,
    formatAgentEnvironmentVariableDate,
  } from "./environmentVariables";

  interface Props {
    variableScope: AgentEnvironmentVariableScope;
  }

  interface SaveInput {
    readonly key: string;
    readonly replacementValue?: string;
  }

  const { variableScope }: Props = $props();

  const agentNoun = useAgentNoun();

  const variablesQuery = useZeroQuery(() =>
    variableScope === "workspace"
      ? queries.agentEnvironmentVariables.workspace({})
      : queries.agentEnvironmentVariables.personal({}),
  );
  const variables = $derived(
    (variablesQuery.current ?? []) as ReadonlyArray<AgentEnvironmentVariableRow>,
  );
  const existingKeys = $derived(variables.map((variable) => variable.key));
  const atLimit = $derived(variables.length >= AGENT_ENVIRONMENT_VARIABLE_LIMIT);

  let editorOpen = $state(false);
  let editTarget = $state<AgentEnvironmentVariableRow>();
  let deleteTarget = $state<AgentEnvironmentVariableRow>();
  let deleteOpen = $state(false);
  let saveFailure = $state<string | null>(null);
  let deleteFailure = $state<string | null>(null);

  const closeEditor = () => {
    editorOpen = false;
    editTarget = undefined;
    saveFailure = null;
  };

  const createVariable = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({ key, replacementValue }: SaveInput) {
        const client = yield* AgentEnvironmentVariablesRPCClient;

        return yield* client.CreateAgentEnvironmentVariable({
          scope: variableScope,
          key,
          value: replacementValue ?? "",
        });
      }),
      onSuccess: () => {
        saveFailure = null;
        closeEditor();
        toast.success(m.settings_agents_env_vars_added_toast());
      },
      onError: (error) => {
        saveFailure = agentEnvironmentVariableFailure(
          error,
          AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE,
        ).line;
      },
    }),
  );

  const updateVariable = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({ key, replacementValue }: SaveInput) {
        const client = yield* AgentEnvironmentVariablesRPCClient;
        const target = editTarget;
        if (!target) return;

        return yield* client.UpdateAgentEnvironmentVariable({
          id: target.id,
          key,
          ...(replacementValue ? { replacementValue } : {}),
        });
      }),
      onSuccess: () => {
        saveFailure = null;
        closeEditor();
        toast.success(m.settings_agents_env_vars_updated_toast());
      },
      onError: (error) => {
        saveFailure = agentEnvironmentVariableFailure(
          error,
          AGENT_ENVIRONMENT_VARIABLE_SAVE_FAILED_LINE,
        ).line;
      },
    }),
  );

  const deleteVariable = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (id: string) {
        const client = yield* AgentEnvironmentVariablesRPCClient;

        return yield* client.DeleteAgentEnvironmentVariable({ id });
      }),
      onSuccess: () => {
        deleteOpen = false;
        deleteTarget = undefined;
        deleteFailure = null;
        toast.success(m.settings_agents_env_vars_deleted_toast());
      },
      onError: (error) => {
        const failure = agentEnvironmentVariableFailure(
          error,
          AGENT_ENVIRONMENT_VARIABLE_DELETE_FAILED_LINE,
        );

        deleteFailure = failure.line;
        if (failure.kind === "notFound") variablesQuery.refetch();
      },
    }),
  );

  const saving = $derived(createVariable.isPending || updateVariable.isPending);

  const add = () => {
    editTarget = undefined;
    editorOpen = true;
  };

  const edit = (variable: AgentEnvironmentVariableRow) => {
    editTarget = variable;
    editorOpen = true;
  };

  const requestDelete = (variable: AgentEnvironmentVariableRow) => {
    deleteFailure = null;
    deleteTarget = variable;
    deleteOpen = true;
  };

  const save = (input: SaveInput) => {
    saveFailure = null;
    if (editTarget) updateVariable.mutate(input);
    else createVariable.mutate(input);
  };
</script>

{#if editorOpen}
  <AgentEnvironmentVariableDialog
    open
    {existingKeys}
    pending={saving}
    failure={saveFailure}
    target={editTarget}
    onOpenChange={(open) => {
      editorOpen = open;
      if (!open) editTarget = undefined;
    }}
    onSave={save}
  />
{/if}

<AlertDialog.Root bind:open={deleteOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title
        >{m.settings_agents_env_vars_delete_title({ key: deleteTarget?.key ?? "" })}</AlertDialog.Title
      >
      <AlertDialog.Description>
        {m.settings_agents_env_vars_delete_description({
          nounPlural: agentNoun.lowerPlural,
          nounTitlePlural: agentNoun.titlePlural,
        })}
      </AlertDialog.Description>
    </AlertDialog.Header>
    {#if deleteFailure}
      <p class="text-sm text-destructive" role="alert">{deleteFailure}</p>
    {/if}
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={deleteVariable.isPending}
        >{m.common_actions_cancel()}</AlertDialog.Cancel
      >
      <AlertDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        disabled={deleteVariable.isPending || !deleteTarget}
        onclick={() => {
          if (deleteTarget) deleteVariable.mutate(deleteTarget.id);
        }}
      >
        {#if deleteVariable.isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_deleting()}
        {:else}
          {m.settings_agents_env_vars_delete_confirm()}
        {/if}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<div class="flex items-center justify-between gap-4 pb-4">
  <div class="min-w-0">
    <h2 class="text-sm font-medium">
      {variableScope === "workspace"
        ? m.settings_agents_env_vars_workspace_heading()
        : m.settings_agents_env_vars_personal_heading()}
    </h2>
    <p class="mt-1 text-[13px] text-muted-foreground">
      {variableScope === "workspace"
        ? m.settings_agents_env_vars_workspace_scope_description({
            nounPlural: agentNoun.lowerPlural,
          })
        : m.settings_agents_env_vars_personal_scope_description({
            nounPlural: agentNoun.lowerPlural,
          })}
    </p>
  </div>
  <Button size="sm" onclick={add} disabled={atLimit || variablesQuery.loading}>
    <Plus class="size-3.5" />
    {m.common_actions_add()}
  </Button>
</div>

{#if atLimit}
  <p class="mb-3 text-[13px] text-muted-foreground" role="status">
    {variableScope === "workspace"
      ? m.settings_agents_env_vars_workspace_limit_reached({ limit: AGENT_ENVIRONMENT_VARIABLE_LIMIT })
      : m.settings_agents_env_vars_personal_limit_reached({ limit: AGENT_ENVIRONMENT_VARIABLE_LIMIT })}
  </p>
{/if}

<div class="overflow-hidden rounded-xl border border-muted-foreground/20">
  {#if variablesQuery.error && variables.length === 0}
    <div class="flex min-h-48 flex-col items-center justify-center px-6 text-center">
      <h3 class="text-sm font-medium">{m.settings_agents_env_vars_load_failed()}</h3>
      <p class="mt-1 text-[13px] text-muted-foreground">
        {m.common_feedback_check_connection_then_try_again()}
      </p>
      <Button class="mt-4" size="sm" variant="outline" onclick={() => variablesQuery.refetch()}>
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else if variablesQuery.loading && variables.length === 0}
    <div class="divide-y" role="status" aria-label={m.settings_agents_env_vars_loading()}>
      {#each [0, 1, 2] as skeleton (skeleton)}
        <div class="flex items-center gap-4 px-4 py-4">
          <div class="min-w-0 flex-1 space-y-2">
            <Skeleton class="h-4 w-32" />
            <Skeleton class="h-3 w-48" />
          </div>
          <Skeleton class="size-8" />
        </div>
      {/each}
    </div>
  {:else if variables.length === 0}
    <div class="flex min-h-48 flex-col items-center justify-center px-6 text-center">
      <h3 class="text-sm font-medium">{m.settings_agents_env_vars_empty_title()}</h3>
      <p class="mt-1 max-w-sm text-[13px] text-muted-foreground">
        {m.settings_agents_env_vars_empty_description({ nounPlural: agentNoun.lowerPlural })}
      </p>
      <Button class="mt-4" size="sm" onclick={add}>
        <Plus class="size-3.5" />
        {m.settings_agents_env_vars_empty_add()}
      </Button>
    </div>
  {:else}
    {#if variablesQuery.incompleteWithData}
      <p class="border-b px-4 py-2 text-xs text-muted-foreground" role="status">
        {m.settings_agents_refreshing_ellipsis()}
      </p>
    {/if}

    <div class="divide-y">
      {#each variables as variable (variable.id)}
        <div class="flex items-center gap-3 px-4 py-3.5 sm:px-5">
          <div class="min-w-0 flex-1">
            <code class="block truncate text-[13px] font-medium">{variable.key}</code>
            <div class="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <span class="font-mono" aria-hidden="true" data-testid="masked-environment-variable">
                {AGENT_ENVIRONMENT_VARIABLE_MASK}
              </span>
              <span class="sr-only">{m.settings_agents_env_vars_value_hidden()}</span>
              <span aria-hidden="true">·</span>
              <span
                >{m.settings_agents_env_vars_updated_at({
                  date: formatAgentEnvironmentVariableDate(variable.updatedAt),
                })}</span
              >
            </div>
          </div>
          <Button
            size="icon"
            variant="ghost"
            class="size-8"
            aria-label={m.settings_agents_env_vars_edit_label({ key: variable.key })}
            onclick={() => edit(variable)}
          >
            <Pencil class="size-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            class="size-8"
            aria-label={m.settings_agents_env_vars_delete_label({ key: variable.key })}
            onclick={() => requestDelete(variable)}
          >
            <Trash class="size-3.5" />
          </Button>
        </div>
      {/each}
    </div>
  {/if}
</div>
