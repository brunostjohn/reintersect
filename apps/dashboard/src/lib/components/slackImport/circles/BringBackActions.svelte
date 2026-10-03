<script lang="ts">
  import type { CircleDraftChannel } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { channelLabel } from "$lib/components/slackImport/format";
  import RowMenuButton from "./RowMenuButton.svelte";
  import { ROW_ACTION_CLASS } from "./rowStyles";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    channel: CircleDraftChannel;
  }

  const { channel }: Props = $props();

  const { ui, actions } = useWorkbench();

  const label = $derived(channelLabel(channel.name));
</script>

<button
  type="button"
  class={ROW_ACTION_CLASS}
  aria-label={m.slack_import_bring_back_label({ channel: label })}
  onclick={(event) => {
    ui.focus.keep(event.currentTarget);
    actions.bringBack(channel.id);
  }}
>
  {m.slack_import_bring_back()}
</button>
<RowMenuButton {channel} />
