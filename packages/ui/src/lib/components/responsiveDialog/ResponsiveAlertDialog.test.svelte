<script lang="ts">
  import type { ResponsiveSurface, ResponsiveVariant } from "./surface";
  import * as ResponsiveDialog from "./index.js";

  interface Props {
    surface: ResponsiveSurface;
    variant?: ResponsiveVariant;
    open?: boolean;
    onAction?: () => void;
    onClosed?: () => void;
    cancelDisabled?: boolean;
  }

  let {
    surface,
    variant = "alert",
    open = $bindable(true),
    onAction,
    onClosed,
    cancelDisabled = false,
  }: Props = $props();
</script>

<span data-testid="open-state">{String(open)}</span>

<ResponsiveDialog.Root {surface} {variant} bind:open>
  <ResponsiveDialog.Content {onClosed}>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Remove thing?</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>This cannot be undone.</ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel disabled={cancelDisabled}>Cancel</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action onclick={onAction}>Remove</ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
