<script lang="ts">
  import { notifications, type NotificationsResult } from "@reintersect/backend/zeroSchema";
  import { useZeroQuery } from "$lib/components/zero";

  interface Props {
    checked?: boolean;
    onChecked?: () => void;
    onUnchecked?: () => void;
    onCheckedChange?: (checked: boolean) => void;
    queryFn?: (res: NotificationsResult) => number;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    label: string;
    options: Parameters<typeof notifications>[1];
  }

  let {
    checked = $bindable(false),
    onChecked,
    onUnchecked,
    onCheckedChange,
    icon: Icon,
    label,
    queryFn,
    options,
  }: Props = $props();

  const notificationsQuery = useZeroQuery((auth) =>
    notifications(auth, { ...options, memberId: auth.memberId })
  );
  const count = $derived(
    notificationsQuery.current ? queryFn?.(notificationsQuery.current) : undefined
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

  {#if count}
    <span class="text-primary ml-1 text-xs">{count}</span>
  {/if}
</button>
