<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    framed?: boolean;
  }

  const { framed = false }: Props = $props();

  const rows = [
    { key: "first", shortcode: "w-20", detail: "w-44" },
    { key: "second", shortcode: "w-28", detail: "w-36" },
    { key: "third", shortcode: "w-16", detail: "w-52" },
  ];
</script>

<div
  class={[
    "divide-y divide-border/70",
    framed && "overflow-hidden rounded-xl border border-muted-foreground/20",
  ]}
  role="status"
  aria-busy="true"
  aria-label={m.settings_workspace_emoji_loading_label()}
>
  {#each rows as row (row.key)}
    <div class="flex items-center gap-3 px-4 py-3 sm:px-5">
      <Skeleton class="size-10 shrink-0 rounded-md" />
      <div class="min-w-0 flex-1">
        <span class="block font-mono text-[13px]">
          <Skeleton class="inline-block h-3 align-middle {row.shortcode}" />
        </span>
        <span class="mt-1 block text-xs">
          <Skeleton class="inline-block h-2.5 max-w-[55vw] align-middle {row.detail}" />
        </span>
      </div>
    </div>
  {/each}
</div>
