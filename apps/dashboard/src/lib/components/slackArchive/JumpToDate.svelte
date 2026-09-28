<script lang="ts">
  import CalendarDays from "@lucide/svelte/icons/calendar-days";
  import { m } from "@reintersect/copy/messages";
  import { Button, Calendar, Popover } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";

  interface CalendarDay {
    year: number;
    month: number;
    day: number;
  }

  interface Props {
    circleSlug: string;
    slackChannelIds: ReadonlyArray<string> | undefined;
    windowStart: number;
    windowEnd: number;
  }

  const { circleSlug, slackChannelIds, windowStart, windowEnd }: Props = $props();

  let open = $state(false);
  let targetAt = $state<number | null>(null);

  const startOfWindowDay = $derived(new Date(windowStart).setHours(0, 0, 0, 0));

  const targetQuery = useZeroQuery(() =>
    targetAt === null
      ? undefined
      : queries.slackArchive.firstAtOrAfter({ circleSlug, createdAt: targetAt, slackChannelIds }),
  );
  const noMessages = $derived(targetAt !== null && targetQuery.notFound);

  const dayStart = ({ year, month, day }: CalendarDay) => new Date(year, month - 1, day).getTime();

  const isOutsideWindow = (date: CalendarDay) => {
    const at = dayStart(date);

    return at < startOfWindowDay || at > windowEnd;
  };

  const handleOpenChange = (next: boolean) => {
    open = next;
    if (!next) targetAt = null;
  };

  $effect(() => {
    const target = targetQuery.current;
    if (targetAt === null || !targetQuery.complete || target === undefined) return;

    window.location.hash = `message-${target.id}`;
    targetAt = null;
    open = false;
  });
</script>

<Popover.Root {open} onOpenChange={handleOpenChange}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="outline"
        size="sm"
        class="h-8 shrink-0 gap-1.5 px-2.5 text-[13px]"
      >
        <CalendarDays class="size-3.5" aria-hidden="true" />
        {m.slack_archive_jump_to_date()}
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content align="end" class="w-auto p-0">
    <Calendar.Calendar
      type="single"
      isDateDisabled={isOutsideWindow}
      onValueChange={(value) => {
        if (value) targetAt = dayStart(value);
      }}
    />
    {#if noMessages}
      <p class="border-t border-border/70 px-3 py-2 text-[13px] text-muted-foreground">
        {m.slack_archive_jump_no_messages()}
      </p>
    {/if}
  </Popover.Content>
</Popover.Root>
