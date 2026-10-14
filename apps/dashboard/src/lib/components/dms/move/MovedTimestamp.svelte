<script module lang="ts">
  const TOOLTIP_DELAY_MS = 700;

  const fullTime = (at: number) =>
    new Date(at).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Timestamp, Tooltip } from "@reintersect/ui";

  interface Props {
    saidAt: number;
    movedAt: number;
    live: boolean;
    class?: string;
  }

  const { saidAt, movedAt, live, class: className }: Props = $props();

  let open = $state(false);

  const said = $derived(open ? fullTime(saidAt) : "");
  const moved = $derived(open ? fullTime(movedAt) : "");
</script>

{#if live}
  <Tooltip.Root delayDuration={TOOLTIP_DELAY_MS} bind:open>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <Timestamp
          {...props}
          size="xs"
          time={saidAt}
          variant="timeOfDay"
          live={false}
          class={className}
          data-chat-timestamp=""
          data-chat-moved-time=""
        />
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content data-chat-moved-tooltip="">
      <p>{m.dm_extras_moved_said({ when: said })}</p>
      <p class="text-white/70">{m.dm_extras_moved_at({ when: moved })}</p>
    </Tooltip.Content>
  </Tooltip.Root>
{:else}
  <Timestamp size="xs" time={saidAt} variant="timeOfDay" live={false} class={className} />
{/if}
