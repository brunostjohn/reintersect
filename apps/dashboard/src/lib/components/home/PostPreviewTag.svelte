<script lang="ts">
  interface Props {
    name: string;
    colors: [`text-${string}-50`, `bg-${string}-900`, `bg-${string}-500`];
  }

  const { name, colors }: Props = $props();
</script>

<div class="flex h-fit items-center gap-1 rounded-full {colors[1]} px-1 align-middle">
  <div aria-hidden="true" class="aspect-square h-2 w-2 rounded-full {colors[2]}"></div>
  <p class="text-xs font-semibold uppercase {colors[0]}">{name}</p>
</div>
