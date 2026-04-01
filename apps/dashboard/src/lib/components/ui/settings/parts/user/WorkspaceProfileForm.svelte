<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators, type queries } from "@reintersect/backend/zero";
  import { Form, Input } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { fade } from "svelte/transition";
  import { superForm } from "sveltekit-superforms";
  import { effectClient } from "sveltekit-superforms/adapters";
  import { WorkspaceProfileFormSchema } from "$lib/components/ui/settings/parts/user/profileFormSchema";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";

  interface Props {
    query: QueryResultType<typeof queries.people.meMember>;
  }

  const { query }: Props = $props();

  const zero = useZero();

  let hasError = $state(false);

  const form = superForm(
    {
      // svelte-ignore state_referenced_locally
      subtitle: query?.subtitle ?? "",
    },
    {
      validators: effectClient(WorkspaceProfileFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        hasError = false;

        const { client, server } = zero.mutate(
          mutators.member.updateProfile({
            subtitle: $formData.subtitle ?? "",
          }),
        );

        try {
          await client;
        } catch (error) {
          hasError = true;
          standardErrorHandler("Failed to update profile", error);
        }

        server.catch(standardErrorHandlerFactory("Failed to update profile"));
      },
    },
  );
  const { form: formData, enhance, delayed } = form;

  const debouncedInput = useDebounce(() => form.submit(), 1000);
</script>

<form use:enhance method="POST" class="max-w-sm space-y-4">
  <Form.Field {form} name="subtitle">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Subtitle</Form.Label>
        <Input
          {...props}
          bind:value={$formData.subtitle}
          oninput={debouncedInput}
          disabled={$delayed && !hasError}
        />
      {/snippet}
    </Form.Control>
    <Form.Description>Your subtitle or tagline.</Form.Description>
    <Form.FieldErrors />
  </Form.Field>
</form>

{#if $delayed && !hasError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <LoaderCircle class="animate-spin" />
    <p>Saving...</p>
  </div>
{/if}

{#if hasError}
  <div class="flex flex-row items-center justify-start gap-2 align-middle" transition:fade>
    <p class="text-sm font-semibold text-red-400">
      There was an error while saving your profile. Please try again.
    </p>
  </div>
{/if}
