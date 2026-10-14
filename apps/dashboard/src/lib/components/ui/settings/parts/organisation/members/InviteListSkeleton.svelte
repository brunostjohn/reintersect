<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";

  interface Props {
    framed: boolean;
  }

  const { framed }: Props = $props();

  const ROWS = [
    { email: "w-44", meta: "w-56" },
    { email: "w-36", meta: "w-48" },
    { email: "w-52", meta: "w-60" },
  ];
</script>

<div
  class={cn(framed && "overflow-hidden rounded-xl border border-muted-foreground/20")}
  role="status"
  aria-label={m.settings_workspace_invites_loading()}
  aria-busy="true"
>
  {#each ROWS as row, index (row.email)}
    <div
      class={cn(
        "flex items-center gap-3 px-4 py-3 @sm:px-5",
        index > 0 && "border-t border-border/70",
      )}
      data-invite-skeleton-row=""
    >
      <Skeleton class="size-8 shrink-0 rounded-md" />
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="block text-sm">
          <Skeleton class={cn("inline-block h-3.5 max-w-full align-middle", row.email)} />
        </span>
        <span class="block text-[13px]">
          <Skeleton class={cn("inline-block h-3 max-w-full align-middle", row.meta)} />
        </span>
      </div>
      <Skeleton class="size-8 shrink-0 rounded-md" />
    </div>
  {/each}
</div>
