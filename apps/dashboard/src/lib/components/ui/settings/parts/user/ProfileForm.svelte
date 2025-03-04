<script lang="ts">
  import { Form, Input } from "@reintersect/ui";
  import { useSession } from "$lib/hooks";
  import { superForm } from "sveltekit-superforms";
  import { profileFormSchema } from "./profileFormSchema";
  import { zodClient } from "sveltekit-superforms/adapters";

  const { user, member } = useSession();

  const form = superForm(
    {
      firstName: user?.firstName,
      lastName: user?.lastName,
      email: user?.email,
      subtitle: member?.subtitle,
    },
    { validators: zodClient(profileFormSchema), SPA: true }
  );

  const { form: formData, enhance } = form;
</script>

<form use:enhance method="POST">
  <Form.Field {form} name="firstName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>First Name</Form.Label>
        <Input {...props} bind:value={$formData.firstName} />
      {/snippet}
    </Form.Control>
    <Form.Description>This is your public display name.</Form.Description>
    <Form.FieldErrors />
  </Form.Field>
  <Form.Field {form} name="lastName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Last Name</Form.Label>
        <Input {...props} bind:value={$formData.lastName} />
      {/snippet}
    </Form.Control>
    <Form.Description>This is your public display name.</Form.Description>
    <Form.FieldErrors />
  </Form.Field>
</form>
