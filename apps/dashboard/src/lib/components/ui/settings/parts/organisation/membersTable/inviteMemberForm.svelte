<script lang="ts">
  import { defaults, superForm } from "sveltekit-superforms";
  import { zod, zodClient } from "sveltekit-superforms/adapters";
  import { Form, Input, Select } from "@reintersect/ui";
  import { createMutation } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { captureException } from "@sentry/sveltekit";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { inviteMemberFormSchema } from "./inviteMemberFormSchema";
  import { reactiveQueryArgs } from "$lib/hooks";
  import { edenRaw, type InferInput } from "$lib/backendClient";

  interface Props {
    onInvited: () => void;
  }

  const { onInvited }: Props = $props();

  const inviteMemberMutation = createMutation(
    reactiveQueryArgs(() => ({
      mutationFn: async (member: InferInput["member"]["post"]["body"]) => {
        const { data, error } = await edenRaw.member.post(member, {
          headers: {
            transformed: true,
          },
        });
        if (error) throw error;

        return data;
      },
      onSuccess: async () => {
        toast.success("Member invited");
        onInvited();
      },
      onError: (e) => {
        captureException(e);
        toast.error("Failed to invite member");
      },
    }))
  );

  const form = superForm(defaults(zod(inviteMemberFormSchema)), {
    validators: zodClient(inviteMemberFormSchema),
    SPA: true,
    onUpdate: async () => {
      await $inviteMemberMutation.mutateAsync({
        email: $formData.email,
        role: $formData.role,
      });
    },
  });

  const { form: formData, enhance, delayed } = form;
</script>

<form use:enhance method="POST" class="grid gap-2">
  <Form.Field {form} name="email">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Email</Form.Label>
        <Input {...props} bind:value={$formData.email} disabled={$delayed} />
      {/snippet}
    </Form.Control>
  </Form.Field>
  <Form.Field {form} name="role">
    <Form.Control>
      {#snippet children({ props })}
        <Form.Label>Role</Form.Label>
        <Select.Root
          type="single"
          bind:value={$formData.role}
          name={props.name}
          disabled={$delayed}
        >
          <Select.Trigger {...props}>
            {$formData.role.charAt(0).toUpperCase() + $formData.role.slice(1)}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="admin">Admin</Select.Item>
            <Select.Item value="member">Member</Select.Item>
          </Select.Content>
        </Select.Root>
      {/snippet}
    </Form.Control>
  </Form.Field>
  <Form.Button type="submit" class="mt-2 w-fit" disabled={$delayed}>
    {#if $delayed}
      <LoaderCircle class="size-4 animate-spin" /> Please wait...
    {:else}
      Invite
    {/if}
  </Form.Button>
</form>
