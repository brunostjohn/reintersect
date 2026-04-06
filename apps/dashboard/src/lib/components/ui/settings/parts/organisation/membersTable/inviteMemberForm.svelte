<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Form, Input, Select } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { defaults, superForm } from "sveltekit-superforms";
  import { effect as effectAdapter, effectClient } from "sveltekit-superforms/adapters";
  import { InviteMemberFormSchema } from "$lib/components/ui/settings/parts/organisation/membersTable/inviteMemberFormSchema";
  import { eq, MemberRPCClient } from "$lib/effect";

  interface Props {
    onInvited: () => void;
  }

  const { onInvited }: Props = $props();

  const inviteMemberMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* ({
        email,
        role,
      }: {
        email: string;
        role: "admin" | "member";
      }) {
        const client = yield* MemberRPCClient;

        return yield* client.InviteMember({ email, role });
      }),
      onSuccess: () => {
        toast.success("Member invited");
        onInvited();
      },
      onError: (e) => {
        captureException(e);
        toast.error("Failed to invite member");
      },
    }),
  );

  const form = superForm(defaults(effectAdapter(InviteMemberFormSchema)), {
    validators: effectClient(InviteMemberFormSchema),
    SPA: true,
    onUpdate: async () => {
      await inviteMemberMutation.mutateAsync({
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
  <Form.Button aria-label="Send Invite" type="submit" class="mt-4 w-fit" disabled={$delayed}>
    {#if $delayed}
      <LoaderCircle class="size-4 animate-spin" />
      Please wait...
    {:else}
      Invite
    {/if}
  </Form.Button>
</form>
