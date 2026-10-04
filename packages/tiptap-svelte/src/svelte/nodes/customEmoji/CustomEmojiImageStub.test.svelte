<script lang="ts">
  interface Props {
    src?: string;
    name: string;
  }

  const { src, name }: Props = $props();
</script>

<img {src} alt={name}>
