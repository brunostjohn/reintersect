<script lang="ts">
  import type { AgentEnvironmentVariableRow } from "./environmentVariables";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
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
        >{editing ? "Edit environment variable" : "Add environment variable"}</Dialog.Title
      >
      <Dialog.Description>
        Values are encrypted and can't be shown again after saving.
      </Dialog.Description>
    </Dialog.Header>

    <form class="space-y-5" autocomplete="off" onsubmit={submit}>
      <div class="space-y-2">
        <Label for="agent-env-key">Variable name</Label>
        <Input
          id="agent-env-key"
          bind:value={key}
          maxlength={128}
          placeholder="e.g. GITHUB_TOKEN"
          autocapitalize="none"
          spellcheck={false}
          disabled={pending}
        />
        <p class="text-xs text-muted-foreground">
          Use letters, numbers, and underscores. The name can't start with a number.
        </p>
      </div>

      <div class="space-y-2">
        <Label for="agent-env-value">{editing ? "Replacement value" : "Value"}</Label>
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
            ? "Leave blank to keep the current value. Saved values remain hidden."
            : `Only your ${agentNoun.lowerPlural} can use this value.`}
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
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {#if pending}
            <LoaderCircle class="size-4 animate-spin" />
            Saving…
          {:else}
            Save variable
          {/if}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
