<script lang="ts">
  import type { HomeSetupChecklist } from "$lib/components/setup";
  import type { SlackImportHomeState } from "./slackImportHome.svelte";
  import { m } from "@reintersect/copy/messages";
  import { HomeSetup } from "$lib/components/setup";
  import { isTerminalView } from "./importStage";
  import SlackImportHomeCard from "./SlackImportHomeCard.svelte";
  import SlackImportSetupSection from "./SlackImportSetupSection.svelte";

  interface Props {
    checklist: HomeSetupChecklist;
    home: SlackImportHomeState;
  }

  const { checklist, home }: Props = $props();

  const hidesImport = $derived(
    checklist.visible && home.view !== null && isTerminalView(home.view),
  );
</script>

<SlackImportHomeCard {home} standalone={checklist.settled && !checklist.visible} />
<HomeSetup
  {checklist}
  hideLabel={hidesImport ? m.slack_import_home_hide_with_setup_label() : undefined}
  onHide={() => home.dismiss()}
>
  {#snippet lead()}
    <SlackImportSetupSection {home} />
  {/snippet}
</HomeSetup>
