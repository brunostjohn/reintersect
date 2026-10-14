<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button, ResponsiveDialog } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";

  interface Props {
    id: string;
    name: string;
    slug: string;
    open: boolean;
    onSuccess?: () => void;
  }

  let { id, name, slug, open = $bindable(), onSuccess }: Props = $props();

  const remove = useZeroMutation(() => ({
    mutator: mutators.teamMember.remove,
    settlement: "authoritative",
    errorMessage: m.common_feedback_remove_member_failed(),
    onSuccess: () => {
      open = false;
      onSuccess?.();
    },
  }));

  const setOpen = (next: boolean) => {
    if (!remove.isPending) open = next;
  };
</script>

<ResponsiveDialog.Root
  variant="alert"
  bind:open={() => open, setOpen}
  drawerDismissible={!remove.isPending}
>
  <ResponsiveDialog.Content
    dialogOnEscapeKeydown={(event) => {
      if (remove.isPending) event.preventDefault();
    }}
  >
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title class="[overflow-wrap:anywhere]">
        {m.settings_circle_members_remove_title({ name })}
      </ResponsiveDialog.Title>
      <ResponsiveDialog.Description>
        {m.circles_members_remove_description()}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <Button
        variant="outline"
        disabled={remove.isPending}
        onclick={() => {
          open = false;
        }}
      >
        {m.common_actions_cancel()}
      </Button>
      <Button
        variant="destructive"
        disabled={remove.isPending}
        onclick={() => void remove.mutate({ teamSlug: slug, memberId: id })}
      >
        {#if remove.isPending}
          <LoaderCircle class="mr-2 size-4 animate-spin" />
        {/if}
        {m.settings_circle_members_remove_confirm()}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
