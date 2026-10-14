<script lang="ts">
  import Skeleton from "@reintersect/ui/components/Skeleton";

  const ROWS = [
    { key: "first", lines: ["w-11/12", "w-2/3"] },
    { key: "second", lines: ["w-1/2"] },
    { key: "third", lines: ["w-10/12", "w-7/12"] },
    { key: "fourth", lines: ["w-1/3"] },
  ];
</script>

<div class="flex flex-col gap-4 px-2 py-3" aria-hidden="true">
  {#each ROWS as row (row.key)}
    <div class="flex gap-3">
      <Skeleton class="size-8 shrink-0 rounded-full" />
      <div class="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <Skeleton class="h-3.5 w-32" />
        {#each row.lines as line (line)}
          <Skeleton class="h-3.5 {line}" />
        {/each}
      </div>
    </div>
  {/each}
</div>
