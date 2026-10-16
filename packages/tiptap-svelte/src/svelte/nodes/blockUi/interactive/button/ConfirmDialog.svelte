<script lang="ts">
  import type { ConfirmSpec } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import * as AlertDialog from "@reintersect/ui/components/AlertDialog";
  import { buttonVariants } from "@reintersect/ui/components/Button";
  import { cn } from "@reintersect/ui/utils";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";

  interface Props {
    spec: ConfirmSpec | undefined;
    label: string;
    destructive: boolean;
    open: boolean;
    onSettled?: (open: boolean) => void;
    onConfirm: () => void;
  }

  let { spec, label, destructive, open = $bindable(), onSettled, onConfirm }: Props = $props();

  let cancel = $state<HTMLElement | null>(null);

  const focusCancel = (event: Event) => {
    event.preventDefault();
    cancel?.focus();
  };

  const confirm = () => {
    open = false;
    onConfirm();
  };
</script>

<AlertDialog.Root bind:open onOpenChangeComplete={onSettled}>
  {#if spec}
    <AlertDialog.Content
      class="w-[calc(100%-2rem)] max-w-md gap-4 rounded-xl p-5 sm:rounded-xl"
      onOpenAutoFocus={focusCancel}
    >
      <AlertDialog.Header class="space-y-1.5 text-left">
        <AlertDialog.Title class="break-words text-[15px] font-medium leading-[1.3]">
          {spec.title}
        </AlertDialog.Title>
        {#if spec.body}
          <AlertDialog.Description class="break-words text-[13px] leading-[1.45] text-tone-neutral">
            {spec.body}
          </AlertDialog.Description>
        {/if}
      </AlertDialog.Header>
      <AlertDialog.Footer class="gap-2 sm:space-x-0">
        <AlertDialog.Cancel bind:ref={cancel} class="mt-0 h-9 px-3.5 text-[13px] sm:mt-0">
          {m.common_actions_cancel()}
        </AlertDialog.Cancel>
        <AlertDialog.Action
          class={cn(
            buttonVariants({ variant: destructive ? "destructive" : "default" }),
            "h-auto min-h-9 whitespace-normal px-3.5 py-1.5 text-[13px] leading-[1.3]",
          )}
          data-intent={destructive ? "destructive" : undefined}
          onclick={confirm}
        >
          <BlockUiLabel labelRole="action" text={label} />
        </AlertDialog.Action>
      </AlertDialog.Footer>
    </AlertDialog.Content>
  {/if}
</AlertDialog.Root>
