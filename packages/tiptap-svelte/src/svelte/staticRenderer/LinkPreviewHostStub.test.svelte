<script lang="ts">
  interface Props {
    root: HTMLElement | null;
  }

  const { root }: Props = $props();
</script>

<span data-testid="link-preview-host" data-root={root?.dataset.testid}></span>
