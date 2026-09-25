<script lang="ts">
  import type {
    ApiKeyExpiry,
    CreateApiKeyFormProps,
  } from "$lib/components/ui/settings/parts/developer/types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Form, Input, Select } from "@reintersect/ui";
  import { toast } from "svelte-sonner";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import { auth } from "$lib/authClient";
  import {
    ApiKeyFormSchema,
    apiKeyExpiryToSeconds,
    createApiKeyFormDefaults,
  } from "$lib/components/ui/settings/parts/developer/apiKeyFormSchema";

  const { onCancel, onCreated }: CreateApiKeyFormProps = $props();

  let creating = $state(false);
  let creationError = $state<string | null>(null);

  const form = superForm(defaults(createApiKeyFormDefaults(), effectAdapter(ApiKeyFormSchema)), {
    SPA: true,
    applyAction: false,
    dataType: "json",
    invalidateAll: false,
    validators: effectClient(ApiKeyFormSchema),
    validationMethod: "oninput",
    onUpdate: async ({ result }) => {
      if (result.type !== "success" || creating) return;

      creating = true;
      creationError = null;

      try {
        const { expiry, metadata, name } = $formData;
        const response = await auth.apiKey.create({
          expiresIn: apiKeyExpiryToSeconds(expiry),
          metadata,
          name: name.trim(),
          prefix: "rei_",
        });

        if (response.error) throw response.error;
        if (!response.data?.key) throw new Error("The created API key was missing its secret");

        await onCreated(response.data.key);
        form.reset();
      } catch (cause) {
        creationError =
          cause instanceof Error ? cause.message : m.settings_user_api_keys_create_failed();
        toast.error(m.settings_user_api_keys_create_failed());
      } finally {
        creating = false;
      }
    },
    warnings: {
      duplicateId: false,
    },
  });

  const { enhance, form: formData } = form;
  const canSubmit = $derived(
    $formData.name.trim().length > 0 && $formData.name.trim().length <= 32,
  );

  const expiryLabel = (expiry: ApiKeyExpiry) =>
    expiry === "Never"
      ? m.settings_user_api_keys_expiry_never()
      : m.common_time_days_plain({ days: expiry });

  const setExpiry = (value: string) => {
    if (value === "Never" || value === "30" || value === "90" || value === "365") {
      $formData.expiry = value;
    }
  };

  const setAccess = (value: string) => {
    if (value === "read" || value === "readWrite") {
      $formData.metadata = { ...$formData.metadata, access: value };
    }
  };

  const resetAndCancel = () => {
    form.reset();
    onCancel();
  };
</script>

<form method="POST" use:enhance class="space-y-5" autocomplete="off">
  <Form.Field {form} name="name">
    <Form.Control>
      {#snippet children({ props: _props })}
        <Form.Label>{m.settings_user_api_keys_column_name()}</Form.Label>
        <Input
          {..._props}
          bind:value={$formData.name}
          maxlength={32}
          placeholder={m.settings_user_api_keys_name_placeholder()}
          onblur={() => {
            $formData.name = $formData.name.trim();
          }}
          disabled={creating}
        />
      {/snippet}
    </Form.Control>
    <Form.Description>{m.settings_user_api_keys_name_description()}</Form.Description>
    <Form.FieldErrors />
  </Form.Field>

  <Form.Field {form} name="expiry">
    <Form.Control>
      {#snippet children({ props: _props })}
        <Form.Label>{m.settings_user_api_keys_expiry()}</Form.Label>
        <Select.Root
          type="single"
          value={$formData.expiry}
          onValueChange={setExpiry}
          disabled={creating}
        >
          <Select.Trigger {..._props}>{expiryLabel($formData.expiry)}</Select.Trigger>
          <Select.Content>
            <Select.Item value="Never">{m.settings_user_api_keys_expiry_never()}</Select.Item>
            <Select.Item value="30">{m.common_time_days_plain({ days: 30 })}</Select.Item>
            <Select.Item value="90">{m.common_time_days_plain({ days: 90 })}</Select.Item>
            <Select.Item value="365">{m.common_time_days_plain({ days: 365 })}</Select.Item>
          </Select.Content>
        </Select.Root>
      {/snippet}
    </Form.Control>
    <Form.Description>{m.settings_user_api_keys_expiry_description()}</Form.Description>
  </Form.Field>

  <Form.Field {form} name="metadata.access">
    <Form.Control>
      {#snippet children({ props: _props })}
        <Form.Label>{m.common_labels_access()}</Form.Label>
        <Select.Root
          type="single"
          value={$formData.metadata.access}
          onValueChange={setAccess}
          disabled={creating}
        >
          <Select.Trigger {..._props}>
            {$formData.metadata.access === "readWrite"
              ? m.common_labels_read_and_write()
              : m.common_labels_read_only()}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="read">
              <div class="flex flex-col gap-0.5 text-left">
                <span>{m.common_labels_read_only()}</span>
                <span class="text-xs text-muted-foreground"
                  >{m.settings_user_api_keys_read_only_description()}</span
                >
              </div>
            </Select.Item>
            <Select.Item value="readWrite">
              <div class="flex flex-col gap-0.5 text-left">
                <span>{m.common_labels_read_and_write()}</span>
                <span class="text-xs text-muted-foreground"
                  >{m.settings_user_api_keys_read_write_description()}</span
                >
              </div>
            </Select.Item>
          </Select.Content>
        </Select.Root>
      {/snippet}
    </Form.Control>
    <Form.Description>{m.settings_user_api_keys_access_description()}</Form.Description>
  </Form.Field>

  {#if creationError}
    <p class="text-sm text-destructive" role="alert">{creationError}</p>
  {/if}

  <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
    <Button type="button" variant="outline" onclick={resetAndCancel} disabled={creating}
      >{m.common_actions_cancel()}</Button
    >
    <Button
      type="submit"
      class="bg-brand-600 text-white hover:bg-brand-700"
      disabled={creating || !canSubmit}
    >
      {#if creating}
        <LoaderCircle class="size-4 animate-spin" />
        {m.common_status_creating()}
      {:else}
        {m.settings_user_api_keys_create_key()}
      {/if}
    </Button>
  </div>
</form>
