<script lang="ts">
  import type { ResponsiveSurface } from "./";
  import * as ResponsiveDialog from "./";

  interface Props {
    surface: ResponsiveSurface;
    open?: boolean;
    splitBody?: boolean;
    dialogHideClose?: boolean;
  }

  let { surface, open = $bindable(true), splitBody = false, dialogHideClose }: Props = $props();
</script>
<ResponsiveDialog.Root {surface} bind:open>
  <ResponsiveDialog.Content {dialogHideClose}>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title>Connect Claude Code</ResponsiveDialog.Title>
      <ResponsiveDialog.Description>Use your Claude subscription.</ResponsiveDialog.Description>
    </ResponsiveDialog.Header>

    {#if splitBody}
      <ResponsiveDialog.Footer>
        {#snippet mobile()}
          <span data-testid="body">phone body</span>
        {/snippet}
        {#snippet desktop()}
          <span data-testid="body">desktop body</span>
        {/snippet}
      </ResponsiveDialog.Footer>
    {:else}
      <ResponsiveDialog.Footer>
        <span data-testid="body">shared body</span>
      </ResponsiveDialog.Footer>
    {/if}
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
