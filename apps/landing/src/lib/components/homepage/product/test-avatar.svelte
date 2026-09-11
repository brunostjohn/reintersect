<script lang="ts">
  interface Props {
    id: string;
    name: string;
    class?: string;
  }

  const { id, name, class: className = "" }: Props = $props();
</script>

<span class={className} data-avatar={id}>{name}</span>
