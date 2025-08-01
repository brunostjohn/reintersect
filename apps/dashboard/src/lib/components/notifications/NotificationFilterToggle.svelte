<script lang="ts">
  import { reactiveQueryArgs } from "$lib/hooks";
  import { createQuery } from "@tanstack/svelte-query";

  interface Props {
    checked?: boolean;
    onChecked?: () => void;
    onUnchecked?: () => void;
    onCheckedChange?: (checked: boolean) => void;
    queryFn?: () => Promise<number>;
    queryKey?: string[];
    icon: any;
    label: string;
  }

  let {
    checked = $bindable(false),
    onChecked,
    onUnchecked,
    onCheckedChange,
    icon: Icon,
    label,
    queryFn,
    queryKey,
  }: Props = $props();

  const countQuery = createQuery<number, Error, number, readonly (string | undefined)[]>(
    reactiveQueryArgs(() => ({
      queryKey: queryKey ?? [],
      queryFn,
      disabled: !queryFn || !queryKey,
    }))
  );
</script>

<button
  class="border-border text-muted-foreground hover:bg-muted flex items-center justify-center gap-2 rounded-full border px-4 py-2 transition-all"
  class:bg-muted={checked}
  class:text-primary={checked}
  onclick={() => {
    checked = !checked;
    onCheckedChange?.(checked);
    if (checked) {
      onChecked?.();
    } else {
      onUnchecked?.();
    }
  }}
>
  <Icon class="size-4" />
  <span class="text-sm">{label}</span>

  {#if $countQuery.data}
    <span class="text-muted-foreground ml-1 text-xs">{$countQuery.data}</span>
  {/if}
</button>
