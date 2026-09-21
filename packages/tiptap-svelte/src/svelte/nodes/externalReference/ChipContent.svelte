<script lang="ts">
  import LinearIcon from "./LinearIcon.svelte";

  interface Props {
    identifier: string;
    title: string | null;
    label?: string;
  }

  const { identifier, title, label }: Props = $props();
</script>

<span class="flex size-4 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-4"
  ><LinearIcon /></span
>
<span class="min-w-0 max-w-[40ch] truncate">{label ?? title ?? identifier}</span>
