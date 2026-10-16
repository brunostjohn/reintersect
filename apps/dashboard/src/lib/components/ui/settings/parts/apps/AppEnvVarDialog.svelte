<script lang="ts">
  import type { AppEnvironmentName, AppEnvVarDraft } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Input, Label, Switch, Textarea } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { isValidEnvKey, isValidEnvValue } from "./appInputs";
  import { ENVIRONMENT_LABELS } from "./appLabels";

  interface Props {
    environment: AppEnvironmentName;
    replacing?: { readonly key: string; readonly secret: boolean };
    presetKey?: string;
    pending: boolean;
    failure: string | null;
    onOpenChange: (open: boolean) => void;
    onSave: (draft: AppEnvVarDraft) => void;
  }

  const { environment, replacing, presetKey, pending, failure, onOpenChange, onSave }: Props =
    $props();

  let key = $state(untrack(() => replacing?.key ?? presetKey ?? ""));
  let value = $state("");
  let secret = $state(untrack(() => replacing?.secret ?? true));
  let invalid = $state<string | null>(null);

  const environmentLabel = $derived(ENVIRONMENT_LABELS[environment]());

  const handleOpenChange = (open: boolean) => {
    if (!open && pending) return;

    onOpenChange(open);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (!isValidEnvKey(key.trim())) invalid = m.apps_env_key_invalid();
    else if (!isValidEnvValue(value)) invalid = m.apps_env_value_invalid();
    else invalid = null;

    if (invalid === null) onSave({ key: key.trim(), value, secret });
  };
</script>

<Dialog.Root open onOpenChange={handleOpenChange}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto overscroll-contain"
    hideClose={pending}
    escapeKeydownBehavior={pending ? "ignore" : "close"}
    interactOutsideBehavior={pending ? "ignore" : "close"}
  >
    <Dialog.Header>
      <Dialog.Title>
        {replacing
          ? m.apps_env_replace_title({ key: replacing.key })
          : m.apps_env_add_title({ environment: environmentLabel })}
      </Dialog.Title>
      <Dialog.Description>{m.apps_env_dialog_description()}</Dialog.Description>
    </Dialog.Header>

    <form class="space-y-5" autocomplete="off" onsubmit={submit} novalidate>
      {#if !replacing}
        <div class="space-y-2">
          <Label for="app-env-key">{m.apps_env_key_label()}</Label>
          <Input
            id="app-env-key"
            bind:value={key}
            maxlength={64}
            placeholder={m.apps_env_key_placeholder()}
            class="font-mono"
            autocapitalize="none"
            spellcheck={false}
            disabled={pending}
          />
        </div>
      {/if}

      <div class="space-y-2">
        <Label for="app-env-value">{m.apps_env_value_label()}</Label>
        <Textarea
          id="app-env-value"
          bind:value
          rows={3}
          class="font-mono text-sm"
          autocomplete="new-password"
          spellcheck={false}
          aria-describedby="app-env-value-hint"
          disabled={pending}
        />
        <p id="app-env-value-hint" class="text-xs text-muted-foreground">
          {m.apps_env_value_hint()}
        </p>
      </div>

      <div class="flex items-center justify-between gap-4">
        <div class="min-w-0">
          <Label for="app-env-secret">{m.apps_env_secret_label()}</Label>
          <p class="mt-1 text-xs text-muted-foreground">{m.apps_env_secret_hint()}</p>
        </div>
        <Switch id="app-env-secret" bind:checked={secret} disabled={pending} />
      </div>

      {#if invalid ?? failure}
        <p class="text-sm text-destructive" role="alert">{invalid ?? failure}</p>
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
            <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
            {m.common_status_saving()}
          {:else}
            {m.apps_env_save()}
          {/if}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
