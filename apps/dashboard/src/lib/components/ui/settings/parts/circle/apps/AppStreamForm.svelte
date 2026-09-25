<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import type {
    AppStreamAvatarChoice,
    AppStreamFields,
    AppStreamFormValues,
  } from "./appStreamFormSchema";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, Form, Input } from "@reintersect/ui";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import AppStreamAvatarField from "./AppStreamAvatarField.svelte";
  import AppStreamDeliveryField from "./AppStreamDeliveryField.svelte";
  import {
    APP_STREAM_FORM_NAME_MAX_LENGTH,
    createAppStreamFormDefaults,
    MutableAppStreamFieldsSchema,
  } from "./appStreamFormSchema";

  interface Props {
    mode: "create" | "edit";
    initial?: { fields: AppStreamFields; avatar: AppAvatar };
    pending: boolean;
    onSubmit: (values: AppStreamFormValues) => void;
    onCancel: () => void;
  }

  const { mode, initial, pending, onSubmit, onCancel }: Props = $props();

  let avatar = $state<AppStreamAvatarChoice | undefined>();

  // svelte-ignore state_referenced_locally
  const form = superForm(
    defaults(
      initial?.fields ?? createAppStreamFormDefaults(),
      effectAdapter(MutableAppStreamFieldsSchema),
    ),
    {
      SPA: true,
      applyAction: false,
      dataType: "json",
      invalidateAll: false,
      resetForm: false,
      validators: effectClient(MutableAppStreamFieldsSchema),
      validationMethod: "oninput",
      onUpdate: ({ form: submitted }) => {
        if (!submitted.valid || pending) return;

        onSubmit({ ...submitted.data, name: submitted.data.name.trim(), avatar });
      },
      warnings: { duplicateId: false },
    },
  );

  const { enhance, form: formData } = form;
  const trimmedName = $derived($formData.name.trim());
  const canSubmit = $derived(
    trimmedName.length > 0 && trimmedName.length <= APP_STREAM_FORM_NAME_MAX_LENGTH,
  );
</script>

<form method="POST" use:enhance class="@container space-y-5" autocomplete="off">
  <Form.Field {form} name="name">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>{m.common_forms_name()}</Form.Label>
        <Input
          {...props}
          bind:value={$formData.name}
          maxlength={APP_STREAM_FORM_NAME_MAX_LENGTH}
          placeholder={m.settings_circle_apps_form_name_placeholder()}
          disabled={pending}
        />
      {/snippet}
    </Form.Control>
    <Form.Description>{m.settings_circle_apps_form_name_description()}</Form.Description>
    <Form.FieldErrors />
  </Form.Field>

  <AppStreamAvatarField bind:value={avatar} initial={initial?.avatar} disabled={pending} />

  <AppStreamDeliveryField {form} disabled={pending} />

  <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
    <Button type="button" variant="outline" onclick={onCancel} disabled={pending}
      >{m.common_actions_cancel()}</Button
    >
    <Button
      type="submit"
      class="bg-brand-600 text-white hover:bg-brand-700"
      disabled={pending || !canSubmit}
    >
      {#if pending}
        <LoaderCircle class="size-4 animate-spin motion-reduce:animate-none" />
        {mode === "create" ? m.settings_circle_apps_form_creating() : m.common_status_saving()}
      {:else}
        {mode === "create" ? m.settings_circle_apps_form_create() : m.settings_circle_apps_form_save()}
      {/if}
    </Button>
  </div>
</form>
