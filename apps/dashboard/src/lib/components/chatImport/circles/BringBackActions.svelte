<script lang="ts">
  import type { CircleDraftChannel } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { draftChannelLabel } from "./channelKind";
  import RowMenuButton from "./RowMenuButton.svelte";
  import { ROW_ACTION_CLASS } from "./rowStyles";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    channel: CircleDraftChannel;
  }

  const { channel }: Props = $props();

  const { ui, actions } = useWorkbench();

  const label = $derived(draftChannelLabel(channel));
</script>

<button
  type="button"
  class={ROW_ACTION_CLASS}
  aria-label={m.chat_import_bring_back_label({ channel: label })}
  onclick={(event) => {
    ui.focus.keep(event.currentTarget);
    actions.bringBack(channel.id);
  }}
>
  {m.chat_import_bring_back()}
</button>
<RowMenuButton {channel} />
