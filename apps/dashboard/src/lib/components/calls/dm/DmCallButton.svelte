<script lang="ts">
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Button, Tooltip } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useDmCallStart } from "./dmCallStart.svelte";

  interface Props {
    partnerMemberId: string;
    partnerName: string;
  }

  const { partnerMemberId, partnerName }: Props = $props();

  const triggerId = $props.id();

  const flag = useCircleChatFlag();
  const dmStart = useDmCallStart();
  const openQuery = useZeroQuery(() =>
    flag.flagValue ? queries.calls.dmOpen({ partnerMemberId }) : undefined,
  );

  const openCall = $derived(openQuery.current);
  const label = $derived(
    openCall
      ? m.calls_dm_join_call_label({ name: partnerName })
      : m.calls_dm_call_label({ name: partnerName }),
  );

  const start = () =>
    void dmStart.start({ partnerMemberId, openCallId: openCall?.id, source: "dm_header" });
</script>

{#if flag.flagValue}
  {#if openCall}
    <Button
      variant="outline"
      class="h-8 shrink-0 gap-2 rounded-full px-3 text-[13px]"
      aria-label={label}
      onclick={start}
    >
      <span
        class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
        aria-hidden="true"
      ></span>
      {m.calls_dm_join_call()}
    </Button>
  {:else}
    <Tooltip.Root delayDuration={700}>
      <Tooltip.Trigger id={triggerId}>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="ghost"
            class="size-8 shrink-0 rounded-md p-0 text-muted-foreground hover:bg-muted/50 hover:text-foreground"
            aria-label={label}
            disabled={dmStart.pending}
            onclick={start}
          >
            <Phone class="size-4" />
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content class="bg-opacity-10 backdrop-blur-md backdrop-saturate-150">
        <p>{m.calls_dm_call()}</p>
      </Tooltip.Content>
    </Tooltip.Root>
  {/if}
{/if}
