<script lang="ts">
  import { Form, Input } from "@reintersect/ui";
  import { superForm } from "sveltekit-superforms";
  import { zodClient } from "sveltekit-superforms/adapters";
  import { useDebounce } from "runed";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { fade } from "svelte/transition";
  import { z } from "zod";
  import { useZero } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";
  import { mutators } from "@reintersect/backend/zeroSchema";
  import { queries } from "@reintersect/backend/zeroSchema";
  import type { QueryResultType } from "@rocicorp/zero";

  interface Props {
    query: QueryResultType<typeof queries.people.meMember>;
  }

  const { query }: Props = $props();

  const workspaceProfileFormSchema = z.object({
    subtitle: z.string().optional(),
  });

  const zero = useZero();

  let hasError = $state(false);

  const form = superForm(
    {
      subtitle: query?.subtitle,
    },
    {
      validators: zodClient(workspaceProfileFormSchema),
      SPA: true,
      resetForm: false,
      applyAction: false,
      invalidateAll: false,
      onUpdate: async ({ result: { type } }) => {
        if (type !== "success") return;

        hasError = false;

        const { client, server } = zero.mutate(
          mutators.member.updateProfile({
            firstName: query?.user?.firstName ?? "",
            lastName: query?.user?.lastName ?? "",
            subtitle: $formData.subtitle ?? "",
          })
        );

        try {
          await client;
        } catch (error) {
          hasError = true;
          standardErrorHandler("Failed to update profile", error);
        }

        server.catch(standardErrorHandlerFactory("Failed to update profile"));
      },
    }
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
