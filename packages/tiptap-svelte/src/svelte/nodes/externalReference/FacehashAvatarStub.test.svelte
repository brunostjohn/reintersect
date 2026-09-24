<script lang="ts">
  interface Props {
    id: string;
    name: string;
    imageUrl?: string | null;
    class?: string;
  }

  const { id, name, imageUrl, class: className }: Props = $props();
</script>

<span
  data-testid="facehash"
  data-facehash-seed={id}
  data-facehash-name={name}
  data-facehash-image={imageUrl ?? ""}
  class={className}
></span>
