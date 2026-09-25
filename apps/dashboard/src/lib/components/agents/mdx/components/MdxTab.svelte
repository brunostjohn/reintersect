<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";
  import { getTabsContext } from "$lib/components/agents/mdx/tabsContext.svelte";

  interface Props {
    props: Record<string, unknown>;
    children: Snippet;
  }

  const { props: attributes, children }: Props = $props();

  const tabs = getTabsContext();
  const index = untrack(() =>
    tabs?.register(
      stringAttr(attributes.label) ??
        m.agents_mdx_tab_default_label({ position: (tabs?.labels.length ?? 0) + 1 }),
    ),
  );
</script>

{#if tabs !== undefined && index !== undefined}
  <div
    role="tabpanel"
    id={tabs.panelId(index)}
    aria-labelledby={tabs.triggerId(index)}
    hidden={tabs.active !== index}
    class="pt-3 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
  >
    {@render children()}
  </div>
{:else}
  {@render children()}
{/if}
