<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    name?: string | null;
  }

  const { name }: Props = $props();
</script>

{#if name}
  {name}
{:else}
  <Skeleton tag="span" class="inline-block h-[1em] w-24 align-middle" aria-hidden="true" />
{/if}
