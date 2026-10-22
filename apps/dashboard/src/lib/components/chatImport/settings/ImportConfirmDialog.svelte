<script lang="ts">
  import { AlertDialog, buttonVariants } from "@reintersect/ui";

  interface Props {
    open?: boolean;
    title: string;
    description: string;
    keepLabel: string;
    confirmLabel: string;
    onConfirm: () => void;
  }

  let {
    open = $bindable(false),
    title,
    description,
    keepLabel,
    confirmLabel,
    onConfirm,
  }: Props = $props();

  const confirm = () => {
    open = false;
    onConfirm();
  };
</script>

<AlertDialog.Root bind:open>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{title}</AlertDialog.Title>
      <AlertDialog.Description>{description}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{keepLabel}</AlertDialog.Cancel>
      <AlertDialog.Action class={buttonVariants({ variant: "destructive" })} onclick={confirm}>
        {confirmLabel}
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
