<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import { RECAP_ATTRIBUTION_URL } from "./recapAttribution";

  interface Props {
    label?: string;
  }

  const { label = m.calls_recap_attribution() }: Props = $props();
</script>

<a
  href={RECAP_ATTRIBUTION_URL}
  class="group -mx-1.5 -my-2 flex w-fit max-w-full items-start gap-2 rounded-md px-1.5 py-2 text-[13px] leading-5 text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
>
  <span class="flex h-[1lh] shrink-0 items-center" aria-hidden="true">
    <ReintersectMark class="h-4 w-auto" />
  </span>
  <span class="min-w-0 [text-wrap:balance]">
    {label}
    <ArrowUpRight
      class="ml-1 inline-block size-3.5 align-[-0.125em] transition-transform duration-200 ease-out group-hover:-translate-y-px group-hover:translate-x-px motion-reduce:transition-none"
      aria-hidden="true"
    />
  </span>
</a>
