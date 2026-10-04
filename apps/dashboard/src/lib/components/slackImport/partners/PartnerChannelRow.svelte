<script lang="ts">
  import type { PartnerChannel } from "./types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import { m } from "@reintersect/copy/messages";
  import { cn, Switch } from "@reintersect/ui";
  import { channelLabel } from "$lib/components/slackImport/format";
  import PartnerLogo from "./PartnerLogo.svelte";
  import { connectNoteLine, partnerName } from "./partnerCopy";

  interface Props {
    entry: PartnerChannel;
    checked: boolean;
    locked?: boolean;
    onCheckedChange: (checked: boolean) => void;
  }

  const { entry, checked, locked = false, onCheckedChange }: Props = $props();

  const switchId = $props.id();

  const offered = $derived(entry.availability === "offered");
  const partner = $derived(partnerName(entry.partner));
  const channel = $derived(channelLabel(entry.name));
  const note = $derived(
    entry.availability === "offered" ? null : connectNoteLine(entry.availability),
  );
</script>

<li class="flex items-center gap-3 px-4 py-3 sm:px-5" data-partner-channel={entry.id}>
  <PartnerLogo partner={entry.partner} class={cn("size-8", !offered && "opacity-60")} />

  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <label
      for={switchId}
      class={cn(
        "truncate text-[13px] font-medium leading-5",
        offered ? "cursor-pointer" : "text-muted-foreground",
      )}
    >
      {partner}
    </label>

    {#if entry.circle}
      <p class="flex min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground">
        <span class="sr-only">
          {m.slack_import_partners_route({ channel, circle: entry.circle.name })}
        </span>
        <span class="truncate" aria-hidden="true">{channel}</span>
        <ArrowRight class="size-3 shrink-0" aria-hidden="true" />
        <span class="flex min-w-0 items-center gap-1" aria-hidden="true">
          <span class="shrink-0">{entry.circle.emoji}</span>
          <span class="truncate">{entry.circle.name}</span>
        </span>
      </p>
    {:else}
      <p class="truncate text-xs leading-4 text-muted-foreground">{channel}</p>
    {/if}

    {#if note}
      <p class="text-pretty text-xs leading-4 text-muted-foreground" data-connect-note>{note}</p>
    {/if}
  </div>

  <Switch
    id={switchId}
    checked={offered && checked}
    disabled={!offered || locked}
    aria-label={m.slack_import_partners_switch({ channel, partner })}
    {onCheckedChange}
  />
</li>
