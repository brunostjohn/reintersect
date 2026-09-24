<script lang="ts">
  interface Props {
    name: string;
    imageUrl?: string | null;
    srcset?: string;
    sizes?: string;
  }

  const { name, imageUrl, srcset, sizes }: Props = $props();
</script>

<img src={imageUrl} {srcset} {sizes} alt={name}>
