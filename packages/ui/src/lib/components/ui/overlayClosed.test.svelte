<script lang="ts">
  import { Dialog } from "#lib/components/ui/index.js";

  interface Props {
    open?: boolean;
    onClosed: () => void;
  }

  let { open = $bindable(false), onClosed }: Props = $props();
</script>

<Dialog.Root bind:open>
  <Dialog.Content {onClosed}>
    <Dialog.Title>Overlay</Dialog.Title>
    <p data-testid="overlay-body">Body</p>
  </Dialog.Content>
</Dialog.Root>
