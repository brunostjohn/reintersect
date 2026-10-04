<script lang="ts">
  import type { HomeSetupChecklist } from "$lib/components/setup";
  import type { ChatImportHomeState } from "./chatImportHome.svelte";
  import { HomeSetup } from "$lib/components/setup";
  import ChatImportHomeCard from "./ChatImportHomeCard.svelte";
  import ChatImportSetupSection from "./ChatImportSetupSection.svelte";
  import { HOME_CARD_LABELS } from "./homeCopy";
  import { isTerminalView } from "./importStage";

  interface Props {
    checklist: HomeSetupChecklist;
    home: ChatImportHomeState;
  }

  const { checklist, home }: Props = $props();

  const hidesImport = $derived(
    checklist.visible && home.view !== null && isTerminalView(home.view),
  );
</script>

<ChatImportHomeCard {home} standalone={checklist.settled && !checklist.visible} />
<HomeSetup
  {checklist}
  hideLabel={hidesImport && home.row ? HOME_CARD_LABELS[home.row.provider].hideWithSetup : undefined}
  onHide={() => home.dismiss()}
>
  {#snippet lead()}
    <ChatImportSetupSection {home} />
  {/snippet}
</HomeSetup>
