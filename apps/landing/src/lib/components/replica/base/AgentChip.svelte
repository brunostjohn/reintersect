<script lang="ts">
  import { CHROME } from "./chrome";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();
</script>

<span
  class={[
    "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-full border border-border px-2 text-[11px] font-medium leading-none text-muted-foreground",
    className,
  ]}
>
  <span class="min-w-0 truncate leading-normal">{CHROME.agent}</span>
</span>
