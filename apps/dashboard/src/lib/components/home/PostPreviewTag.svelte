<script lang="ts">
  interface Props {
    name: string;
    color: string;
  }

  const { name, color }: Props = $props();
</script>

<div class="flex h-fit items-center gap-1 rounded-full bg-{color}-900 px-1 align-middle">
  <div aria-hidden="true" class="aspect-square h-2 w-2 rounded-full bg-{color}-500"></div>
  <p class="text-xs font-semibold uppercase text-{color}-50">{name}</p>
</div>
