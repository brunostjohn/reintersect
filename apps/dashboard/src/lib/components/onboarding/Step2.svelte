<script lang="ts">
  import { Form, Input } from "@reintersect/ui";
  import { superForm, defaults } from "sveltekit-superforms";
  import { zod } from "sveltekit-superforms/adapters";
  import { toast } from "svelte-sonner";
  import { auth } from "$lib";
  import { step2Schema } from "./step2";

  interface Props {
    continueFn: () => void;
  }

  const { continueFn }: Props = $props();

  const orgStore = auth.useActiveOrganization();
  const { data: org } = $derived($orgStore);
  $effect(() => {
    if (org) {
      continueFn();
    }
  });

  const form = superForm(
    // eslint-disable-next-line svelte/valid-compile
    org ? defaults({ orgName: org.name }, zod(step2Schema)) : defaults(zod(step2Schema)),
    {
      SPA: true,
      validators: zod(step2Schema),
      onUpdate: async ({ form }) => {
        if (!form.valid) return;
        const { error } = await auth.organization.create({
          name: form.data.orgName,
          slug: form.data.orgName.toLowerCase().replace(/\s/g, "-"),
        });
        if (error) {
          toast.error("Failed to create organization");
          return;
        }
        continueFn();
      },
    }
  );

  const { form: formData, enhance } = form;
</script>

<form method="POST" use:enhance>
  <Form.Field {form} name="orgName">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Workspace Name</Form.Label>
        <Input {...props} bind:value={$formData.orgName} />
      {/snippet}
    </Form.Control>
    <Form.FieldErrors />
  </Form.Field>
  <Form.Button class="mt-4 w-full">Continue</Form.Button>
</form>
