<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { boolAttr, stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { props: attributes, children }: Props = $props();

  const title = $derived(stringAttr(attributes.title) ?? m.agents_mdx_details_default_title());
  const open = $derived(boolAttr(attributes.open));
</script>

<details class="border-card-foreground/15 group my-3 rounded-lg border" {open}>
  <summary
    class="text-foreground hover:bg-muted/50 flex min-h-11 cursor-pointer select-none list-none items-center gap-2 rounded-lg px-3 py-2 font-medium [&::-webkit-details-marker]:hidden"
  >
    <ChevronRight
      class="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90"
    />
    {title}
  </summary>
  <div class="px-3 pb-3 pl-9 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
    {@render children()}
  </div>
</details>
