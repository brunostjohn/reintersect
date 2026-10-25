<script lang="ts">
  import type { BrowserTabRow, CodingPreviewRow } from "./types.ts";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import BrowserTab from "./BrowserTab.svelte";

  interface Props {
    tab: BrowserTabRow;
  }

  const { tab }: Props = $props();

  const frameUrlFor = ({ hostname }: CodingPreviewRow, path: string) =>
    `https://${hostname}${path}`;

  setIsPhoneContext();
</script>

<Tooltip.Provider>
  <BrowserTab
    {tab}
    panel={{ tabs: [], activate: () => undefined, conversationType: "claudeCode" }}
    conversationId="conversation-test"
    active
    {frameUrlFor}
  />
</Tooltip.Provider>
