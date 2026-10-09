<script lang="ts">
  import type { PublicLinksTab } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { RecapToggle } from "@reintersect/recap-svelte";

  interface Props {
    tab: PublicLinksTab;
    class?: string;
  }

  let { tab = $bindable(), class: className }: Props = $props();

  const OPTIONS = [
    { value: "links" as const, label: m.public_links_settings_tab_links() },
    { value: "recaps" as const, label: m.public_links_settings_tab_recaps() },
  ];
</script>

<RecapToggle
  label={m.public_links_settings_tabs_label()}
  options={OPTIONS}
  value={tab}
  onChange={(next) => {
    tab = next;
  }}
  class={className}
/>
