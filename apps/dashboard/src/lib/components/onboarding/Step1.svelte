<script lang="ts">
  import { Form, Input } from "@reintersect/ui";
  import { superForm, defaults } from "sveltekit-superforms";
  import { zod } from "sveltekit-superforms/adapters";
  import { toast } from "svelte-sonner";
  import { auth } from "$lib";
  import { step1Schema } from "./step1";

  interface Props {
    continueFn: () => void;
  }

  const { continueFn }: Props = $props();

  const sessionStore = auth.useSession();
  const { data: session } = $derived($sessionStore);

  const form = superForm(
    defaults(
      // eslint-disable-next-line svelte/valid-compile
      { firstName: session?.user?.firstName, lastName: session?.user?.lastName },
      zod(step1Schema)
    ),
    {
      SPA: true,
      validators: zod(step1Schema),
      onUpdate: async ({ form }) => {
        if (!form.valid) return;
        const { error } = await auth.updateUser({
          firstName: form.data.firstName,
          lastName: form.data.lastName,
        });
        if (error) {
          toast.error("Failed to update name");
          return;
        }

        continueFn();
      },
    }
  );

  const { form: formData, enhance } = form;
</script>

<form method="POST" use:enhance>
  <Form.Field {form} name="firstName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>First Name</Form.Label>
        <Input {...props} bind:value={$formData.firstName} />
      {/snippet}
    </Form.Control>
    <Form.FieldErrors />
  </Form.Field>
  <Form.Field {form} name="lastName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Last Name</Form.Label>
        <Input {...props} bind:value={$formData.lastName} />
      {/snippet}
    </Form.Control>
    <Form.FieldErrors />
  </Form.Field>
  <Form.Button class="mt-4 w-full">Continue</Form.Button>
</form>
