<script lang="ts">
  interface Props {
    slug: string;
  }

  const { slug }: Props = $props();
</script>

<span hidden data-visit-tracker={slug}></span>
