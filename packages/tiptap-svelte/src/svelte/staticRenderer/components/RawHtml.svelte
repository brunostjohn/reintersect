<script lang="ts">
  interface Props {
    html: string;
  }

  const { html }: Props = $props();
</script>

<!-- Only pass HTML produced by the static renderer, where text nodes and attributes are escaped. -->
{@html html}
