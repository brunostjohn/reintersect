<script lang="ts">
  import type { ContextWaiting, DmWaitingSide } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn, relativeAge } from "@reintersect/ui";
  import { phaseLabel } from "$lib/components/circleChat/primitives";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import ContextRow from "./ContextRow.svelte";
  import ContextSection from "./ContextSection.svelte";

  const WAITING_LIMIT = 5;

  interface Props {
    waiting: ReadonlyArray<ContextWaiting>;
    partnerName: string;
    nowMs: number;
  }

  const { waiting, partnerName, nowMs }: Props = $props();

  const sideLabel = (side: DmWaitingSide) => {
    if (side === "viewer") return m.circle_chat_status_waiting_on_you();
    if (side === "both") return m.dm_context_waiting_on_both();

    return partnerName
      ? m.circle_chat_status_waiting_on({ name: partnerName })
      : phaseLabel("waiting");
  };
</script>

<ContextSection
  name="waiting"
  label={m.dm_context_section_waiting()}
  items={waiting}
  key={({ id }) => id}
  limit={WAITING_LIMIT}
>
  {#snippet row(item)}
    <ContextRow href={item.href} title={item.title} machine={item.machineTitle}>
      {#snippet leading()}
        <StatusIcon phase="waiting" icon={null} class="size-3.5" />
      {/snippet}

      {#snippet line()}
        <span class={cn(item.side !== "partner" && "font-medium text-foreground/80")}>
          {sideLabel(item.side)}
        </span>
        {#if item.circle}
          <span aria-hidden="true">·</span>
          <span><span aria-hidden="true">{item.circle.emoji}</span> {item.circle.name}</span>
        {/if}
      {/snippet}

      {#snippet trailing()}
        {relativeAge(item.lastMessageAt, nowMs, "narrow")}
      {/snippet}
    </ContextRow>
  {/snippet}
</ContextSection>
