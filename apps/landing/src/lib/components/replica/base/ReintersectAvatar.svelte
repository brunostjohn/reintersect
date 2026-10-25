<script lang="ts">
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";

  interface Props {
    size: number;
    class?: string;
  }

  const { size, class: className }: Props = $props();
</script>

<span
  class={[
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-foreground",
    className,
  ]}
  style:width="{size}px"
  style:height="{size}px"
  data-replica-avatar="reintersect"
>
  <ReintersectMark class="h-[62%] w-auto shrink-0" />
</span>
