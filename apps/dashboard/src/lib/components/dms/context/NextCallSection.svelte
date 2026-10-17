<script lang="ts">
  import type { ContextCall } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { isInJoinWindow } from "$lib/components/calls/callCardState";
  import { formatScheduledFor, formatStartsIn } from "$lib/components/calls/callFormat";
  import { KindGlyph } from "$lib/components/circleChat/primitives";
  import ContextRow from "./ContextRow.svelte";
  import ContextSection from "./ContextSection.svelte";

  interface Props {
    call: ContextCall;
    partnerName: string;
    nowMs: number;
  }

  const { call, partnerName, nowMs }: Props = $props();

  const directTitle = $derived(
    partnerName ? m.calls_dm_title({ name: partnerName }) : m.calls_dm_call(),
  );
  const when = $derived.by(() => {
    if (call.live) return m.dm_context_call_live();
    if (call.scheduledFor === null) return m.calls_format_starts_now();
    if (isInJoinWindow(call.scheduledFor, nowMs)) return formatStartsIn(call.scheduledFor, nowMs);

    return formatScheduledFor({ scheduledFor: call.scheduledFor, nowMs });
  });
</script>

<ContextSection
  name="call"
  label={m.dm_context_section_call()}
  items={[call]}
  key={({ id }) => id}
  counted={false}
>
  {#snippet row(item)}
    <ContextRow href={item.href} title={item.title ?? directTitle}>
      {#snippet leading()}
        <KindGlyph kind="call" />
      {/snippet}

      {#snippet line()}
        {#if item.live}
          <span
            class="mr-1 inline-block size-1.5 rounded-full bg-brand-600 align-middle dark:bg-brand-300"
            aria-hidden="true"
          ></span>
        {/if}
        <span class={cn("tabular-nums", item.live && "text-foreground")}>{when}</span>
        {#if item.circle}
          <span aria-hidden="true">·</span>
          <span><span aria-hidden="true">{item.circle.emoji}</span> {item.circle.name}</span>
        {/if}
      {/snippet}
    </ContextRow>
  {/snippet}
</ContextSection>
