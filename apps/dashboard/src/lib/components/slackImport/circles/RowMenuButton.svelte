<script lang="ts">
  import type { CircleDraftChannel } from "./types";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { channelLabel } from "$lib/components/slackImport/format";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    channel: CircleDraftChannel;
  }

  const { channel }: Props = $props();

  const { ui } = useWorkbench();

  const open = (anchor: HTMLElement) =>
    ui.menu.show({ target: { kind: "channel", id: channel.id }, anchor, origin: anchor });
</script>

<button
  type="button"
  class="inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-[menu-open]/row:bg-muted group-data-[menu-open]/row:text-foreground @xl/rows:size-7"
  aria-haspopup="menu"
  aria-label={m.slack_import_channel_options({ channel: channelLabel(channel.name) })}
  onclick={(event) => open(event.currentTarget)}
>
  <Ellipsis class="size-5 @xl/rows:size-4" aria-hidden="true" />
</button>
