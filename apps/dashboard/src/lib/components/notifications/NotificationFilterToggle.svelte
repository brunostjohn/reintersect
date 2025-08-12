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
  class="flex items-center justify-center gap-2 rounded-full border border-border px-4 py-2 text-muted-foreground transition-all hover:bg-muted"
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
    <span class="ml-1 text-xs text-primary">{$countQuery.data}</span>
  {/if}
</button>
