<script lang="ts">
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    checked: boolean;
    onChecked: () => void;
    onUnchecked?: () => void;
    onCheckedChange?: (checked: boolean) => void;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    label: string;
    isArchived?: boolean;
  }

  let {
    checked = $bindable(),
    onChecked,
    onUnchecked,
    onCheckedChange,
    icon: Icon,
    label,
    isArchived = false,
  }: Props = $props();

  const notificationsQuery = useZeroQuery(() => queries.notifications.badge({ isArchived }));

  const count = $derived(notificationsQuery.current?.length);
  const countLabel = $derived(count !== undefined && count >= 100 ? "99+" : String(count ?? 0));
</script>

<button
  type="button"
  class="flex items-center justify-center gap-2 rounded-full border border-border px-4 py-2 text-muted-foreground transition-all hover:bg-muted"
  class:bg-muted={checked}
  class:text-primary={checked}
  onclick={() => {
    checked = !checked;
    onCheckedChange?.(checked);
    if (checked) {
      onChecked();
    } else {
      onUnchecked?.();
    }
  }}
>
  <Icon class="size-4" />
  <span class="text-sm">{label}</span>

  {#if count !== undefined}
    <span class="ml-1 text-xs text-primary">{countLabel}</span>
  {/if}
</button>
