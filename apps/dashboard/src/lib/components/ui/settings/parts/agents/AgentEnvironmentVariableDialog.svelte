<script lang="ts">
  import type { AgentEnvironmentVariableRow } from "./environmentVariables";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Input, Label, Textarea } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { useAgentNoun } from "$lib/preferences";
  import {
    AGENT_ENVIRONMENT_VARIABLE_VALUE_LIMIT,
    validateAgentEnvironmentVariable,
  } from "./environmentVariables";

  interface SaveInput {
    readonly key: string;
    readonly replacementValue?: string;
  }

  interface Props {
    open: boolean;
    existingKeys: ReadonlyArray<string>;
    pending: boolean;
    failure?: string | null;
    target?: AgentEnvironmentVariableRow;
    onOpenChange: (open: boolean) => void;
    onSave: (input: SaveInput) => void;
  }

  let {
    open,
    existingKeys,
    pending,
    failure = null,
    target,
    onOpenChange,
    onSave,
  }: Props = $props();

  const agentNoun = useAgentNoun();

  let key = $state(untrack(() => target?.key ?? ""));
  let value = $state("");
  let error = $state<string | null>(null);

  const editing = $derived(target !== undefined);

  const reset = () => {
    key = "";
    value = "";
    error = null;
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && pending) return;
    if (!nextOpen) reset();

    onOpenChange(nextOpen);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    const validationError = validateAgentEnvironmentVariable({
      existingKeys,
      key,
      originalKey: target?.key,
      value,
      valueRequired: !editing,
    });
    if (validationError) {
      error = validationError;
      return;
    }

    error = null;
    onSave({
      key: key.trim(),
      ...(value ? { replacementValue: value } : {}),
    });
  };
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain"
    hideClose={pending}
    escapeKeydownBehavior={pending ? "ignore" : "close"}
    interactOutsideBehavior={pending ? "ignore" : "close"}
  >
    <Dialog.Header>
      <Dialog.Title
        >{editing
          ? m.settings_agents_env_var_dialog_edit_title()
          : m.settings_agents_env_var_dialog_add_title()}</Dialog.Title
      >
      <Dialog.Description>
        {m.settings_agents_env_var_dialog_description()}
      </Dialog.Description>
    </Dialog.Header>

    <form class="space-y-5" autocomplete="off" onsubmit={submit}>
      <div class="space-y-2">
        <Label for="agent-env-key">{m.settings_agents_env_var_dialog_name_label()}</Label>
        <Input
          id="agent-env-key"
          bind:value={key}
          maxlength={128}
          placeholder={m.settings_agents_env_var_dialog_name_placeholder()}
          autocapitalize="none"
          spellcheck={false}
          disabled={pending}
        />
        <p class="text-xs text-muted-foreground">
          {m.settings_agents_env_var_dialog_name_hint()}
        </p>
      </div>

      <div class="space-y-2">
        <Label for="agent-env-value"
          >{editing
            ? m.settings_agents_env_var_dialog_replacement_value_label()
            : m.settings_agents_env_var_dialog_value_label()}</Label
        >
        <Textarea
          id="agent-env-value"
          bind:value
          maxlength={AGENT_ENVIRONMENT_VARIABLE_VALUE_LIMIT}
          rows={4}
          class="font-mono text-sm"
          placeholder="sk-live-4f9c2ab1…"
          autocomplete="new-password"
          spellcheck={false}
          disabled={pending}
        />
        <p class="text-xs text-muted-foreground">
          {editing
            ? m.settings_agents_env_var_dialog_keep_value_hint()
            : m.settings_agents_env_var_dialog_value_hint({ nounPlural: agentNoun.lowerPlural })}
        </p>
      </div>

      {#if error ?? failure}
        <p class="text-sm text-destructive" role="alert">{error ?? failure}</p>
      {/if}

      <Dialog.Footer>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onclick={() => handleOpenChange(false)}
        >
          {m.common_actions_cancel()}
        </Button>
        <Button type="submit" disabled={pending}>
          {#if pending}
            <LoaderCircle class="size-4 animate-spin" />
            {m.common_status_saving()}
          {:else}
            {m.settings_agents_env_var_dialog_save()}
          {/if}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
