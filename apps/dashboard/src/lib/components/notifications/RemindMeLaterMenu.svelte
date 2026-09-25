<script lang="ts">
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import Calendar from "@lucide/svelte/icons/calendar";
  import { m } from "@reintersect/copy/messages";
  import { ContextMenu, Dropdown } from "@reintersect/ui";
  import SatansNlpTimeSelector from "$lib/components/notifications/SatansNLPTimeSelector.svelte";

  interface Props {
    onPick: (date: Date) => void;
    variant: "dropdown" | "context-menu";
  }

  const { onPick, variant }: Props = $props();

  let satansNlpTimeSelector = $state<SatansNlpTimeSelector | undefined>(undefined);

  const isEmpty = $derived(satansNlpTimeSelector?.getEmpty());

  let currentParsedDate = $state<Date | null>(null);

  const handleParsed = (date: Date | null) => {
    currentParsedDate = date;
  };

  const formatDate = (date: Date) => {
    const now = new Date();

    const adjustedDate = normalizeDate(date);
    const diffMs = adjustedDate.getTime() - now.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);
    const diffDays = diffMs / (1000 * 60 * 60 * 24);

    // Check if times are the same (within 1 minute tolerance)
    const isSameTime =
      Math.abs(adjustedDate.getHours() - now.getHours()) === 0 &&
      Math.abs(adjustedDate.getMinutes() - now.getMinutes()) <= 1;

    // Helper to format time
    const formatTime = (date: Date) =>
      date.toLocaleString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });

    // Helper to get day name
    const getDayName = (date: Date) => date.toLocaleDateString("en-US", { weekday: "long" });

    // Helper to get month name
    const getMonthName = (date: Date) => date.toLocaleDateString("en-US", { month: "long" });

    // Helper to check if it's next week exactly (same day of week, same time)
    const isNextWeekExact = () => {
      const nextWeekDate = new Date(now);
      nextWeekDate.setDate(now.getDate() + 7);
      return adjustedDate.getDay() === nextWeekDate.getDay() && isSameTime;
    };

    // Helper to check if it's this week (same day of week, same time)
    const isThisWeekExact = () => {
      const thisWeekDate = new Date(now);
      thisWeekDate.setDate(now.getDate() + ((adjustedDate.getDay() - now.getDay() + 7) % 7));
      return (
        adjustedDate.getDay() !== now.getDay() &&
        adjustedDate.getTime() === thisWeekDate.getTime() &&
        isSameTime
      );
    };

    // Same time logic
    if (isSameTime) {
      // Today - return relative time
      if (diffDays < 1) {
        if (diffHours < 1) {
          const diffMinutes = Math.round(diffMs / (1000 * 60));
          return m.common_time_in_minutes({ count: diffMinutes });
        }
        const hours = Math.round(diffHours);
        return m.common_time_in_hours({ count: hours });
      }

      // Tomorrow
      if (diffDays >= 1 && diffDays < 2) {
        return m.notifications_remind_tomorrow();
      }

      // This week
      if (isThisWeekExact()) {
        return getDayName(adjustedDate);
      }

      // Next week exactly
      if (isNextWeekExact()) {
        return m.notifications_remind_next_week();
      }

      // Further than next week but this year
      if (adjustedDate.getFullYear() === now.getFullYear()) {
        return m.notifications_remind_day_date_month({
          dayName: getDayName(adjustedDate),
          dayOfMonth: adjustedDate.getDate(),
          monthName: getMonthName(adjustedDate),
        });
      }

      // Next year or beyond
      return adjustedDate.toLocaleDateString("en-GB"); // DD/MM/YYYY
    }

    // Different time logic
    const timeStr = formatTime(adjustedDate);

    // Today with different time
    if (diffDays < 1) {
      // Show time only if more than 2 hours in the future
      if (diffHours > 2) {
        return m.notifications_remind_at_time({ time: timeStr });
      }
      // For 2 hours or less, still show relative time
      if (diffHours < 1) {
        const diffMinutes = Math.round(diffMs / (1000 * 60));
        return m.common_time_in_minutes({ count: diffMinutes });
      }
      const hours = Math.round(diffHours);
      return m.common_time_in_hours({ count: hours });
    }

    // Tomorrow with different time
    if (diffDays >= 1 && diffDays < 2) {
      return m.notifications_remind_tomorrow_at_time({ time: timeStr });
    }

    // This week with different time
    if (diffDays < 7 && adjustedDate.getDay() !== now.getDay()) {
      return m.notifications_remind_day_at_time({
        dayName: getDayName(adjustedDate),
        time: timeStr,
      });
    }

    // Next week exactly but different time
    if (isNextWeekExact()) {
      return m.notifications_remind_time_next_week({ time: timeStr });
    }

    // Further than next week but this year
    if (adjustedDate.getFullYear() === now.getFullYear()) {
      return m.notifications_remind_time_day_date_month({
        time: timeStr,
        dayName: getDayName(adjustedDate),
        dayOfMonth: adjustedDate.getDate(),
        monthName: getMonthName(adjustedDate),
      });
    }

    // Next year or beyond
    return m.notifications_remind_time_date({
      time: timeStr,
      date: adjustedDate.toLocaleDateString("en-GB"),
    });
  };

  // Normalize the date to the next occurrence if it's in the past
  const normalizeDate = (inputDate: Date): Date => {
    const now = new Date();
    const normalized = new Date(inputDate);

    // If the date is in the past, find the next occurrence
    if (normalized.getTime() < now.getTime()) {
      // If it's the same day of week but past time, go to next week
      if (normalized.getDay() === now.getDay()) {
        normalized.setDate(normalized.getDate() + 7);
      } else {
        // For different days, calculate days until next occurrence
        const targetDay = normalized.getDay();
        const currentDay = now.getDay();

        // Calculate days to add to get to the target day
        let daysToAdd = targetDay - currentDay;
        if (daysToAdd <= 0) {
          daysToAdd += 7; // Go to next week
        }

        normalized.setDate(now.getDate() + daysToAdd);
      }
    }

    return normalized;
  };

  // Reactive normalized date that can be used throughout the component
  const normalizedDate = $derived(currentParsedDate ? normalizeDate(currentParsedDate) : null);
</script>

{#if variant === "context-menu"}
  <ContextMenu.Sub>
    <ContextMenu.SubTrigger>
      <AlarmClock class="mr-4 size-4" />
      {m.notifications_remind_me_later()}
    </ContextMenu.SubTrigger>
    <ContextMenu.SubContent class="w-64" side="right" align="start">
      <SatansNlpTimeSelector bind:this={satansNlpTimeSelector} onParsed={handleParsed} />
      {@render items()}
    </ContextMenu.SubContent>
  </ContextMenu.Sub>
{:else}
  <Dropdown.Group>
    <Dropdown.Sub>
      <Dropdown.SubTrigger>
        <AlarmClock class="mr-4 size-4" />
        {m.notifications_remind_me_later()}
      </Dropdown.SubTrigger>
      <Dropdown.SubContent class="w-64" side="left" align="start">
        <SatansNlpTimeSelector bind:this={satansNlpTimeSelector} onParsed={handleParsed} />
        {@render items()}
      </Dropdown.SubContent>
    </Dropdown.Sub>
  </Dropdown.Group>
{/if}

{#snippet items()}
  {#if isEmpty || !currentParsedDate}
    {@render item(
      variant,
      () => onPick(new Date(Date.now() + 5 * 60 * 1000)),
      Calendar,
      m.notifications_remind_in_five_minutes()
    )}
    {@render item(
      variant,
      () => onPick(new Date(Date.now() + 60 * 60 * 1000)),
      Calendar,
      m.notifications_remind_in_an_hour()
    )}
    {@render item(
      variant,
      () => onPick(new Date(Date.now() + 24 * 60 * 60 * 1000)),
      Calendar,
      m.notifications_remind_tomorrow()
    )}
  {:else if normalizedDate}
    {@render item(variant, () => onPick(normalizedDate), Calendar, formatDate(normalizedDate))}
  {/if}
{/snippet}

{#snippet item(variant: "dropdown" | "context-menu", onclick: () => void, Icon: any, label: string)}
  {#if variant === "dropdown"}
    <Dropdown.Item {onclick}>
      <Icon class="mr-4 size-4" />
      {label}
    </Dropdown.Item>
  {:else}
    <ContextMenu.Item {onclick}>
      <Icon class="mr-4 size-4" />
      {label}
    </ContextMenu.Item>
  {/if}
{/snippet}
