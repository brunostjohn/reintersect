<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, ResponsiveDialog } from "@reintersect/ui";

  interface Props {
    open?: boolean;
    count?: number;
    onConfirm: () => void;
  }

  let { open = $bindable(false), count, onConfirm }: Props = $props();

  const body = $derived.by(() => {
    if (count === undefined) return m.public_links_admin_disable_body_all();

    return count > 0
      ? m.public_links_admin_disable_body({ count })
      : m.public_links_admin_disable_body_none();
  });
</script>

<ResponsiveDialog.Root variant="alert" bind:open>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>{m.public_links_admin_disable_title()}</ResponsiveDialog.Title>
      <ResponsiveDialog.Description class="text-pretty">
        {body}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel>{m.common_actions_cancel()}</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        onclick={onConfirm}
      >
        {m.public_links_admin_disable_action()}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
