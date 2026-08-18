<script lang="ts">
  import { Skeleton } from "@reintersect/ui";

  interface Props {
    titleWidth: string;
    lineWidths: [string, string, string, string];
  }

  const { titleWidth, lineWidths }: Props = $props();
</script>

<div class="overflow-hidden rounded-xl border border-border/80 bg-card">
  <div class="flex h-[225px] flex-col px-6 py-[22px]">
    <Skeleton class="h-[22px] rounded-md" style={`width:${titleWidth}`} />
    <div class="mt-[18px] flex flex-col gap-[11px]">
      {#each lineWidths as width (width)}
        <Skeleton class="h-[9px] rounded-md" style={`width:${width}`} />
      {/each}
    </div>
    <div class="mt-auto flex items-center">
      <Skeleton class="h-3 w-[104px] rounded-md" />
      <Skeleton class="ml-auto h-3 w-[26px] rounded-md" />
    </div>
  </div>
</div>
