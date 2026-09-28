<script lang="ts">
  interface Props {
    name: string;
    imageUrl?: string | null;
    srcset?: string;
    sizes?: string;
    loading?: boolean;
  }

  const { name, imageUrl, srcset, sizes, loading }: Props = $props();
</script>

{#if loading}
  <span data-avatar-loading></span>
{:else}
  <img src={imageUrl} {srcset} {sizes} alt={name}>
{/if}
