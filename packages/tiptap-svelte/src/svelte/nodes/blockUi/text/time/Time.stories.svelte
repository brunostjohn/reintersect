<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import {
    block,
    header,
    isoFromNow,
    text,
    time,
    uiText,
  } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Text/Time",
    component: BlockUiStoryHarness,
  });

  const DARK = { darkMode: { current: "dark" } };

  const MINUTE = 60_000;
  const DAY = 86_400_000;

  const row = (label: string, datetime: string, format?: string) =>
    uiText(undefined, text(`${label}: `), time(datetime, format));

  const FORMATS = block(
    "Every time format",
    row("Relative", isoFromNow(-4 * MINUTE), "relative"),
    row("Date", isoFromNow(-3 * DAY), "date"),
    row("Date and time", isoFromNow(-3 * DAY), "datetime"),
    row("Time today", isoFromNow(-MINUTE), "time"),
    row("Time, not today", isoFromNow(-3 * DAY), "time"),
    row("Default", isoFromNow(-3 * DAY)),
  );

  const RELATIVE = block(
    "Relative times in the past and future",
    row("Just now", isoFromNow(-10_000), "relative"),
    row("Minutes ago", isoFromNow(-12 * MINUTE), "relative"),
    row("Hours ago", isoFromNow(-5 * 60 * MINUTE), "relative"),
    row("Nine days ago", isoFromNow(-9 * DAY), "relative"),
    row("Two weeks ago", isoFromNow(-14 * DAY), "relative"),
    row("In ten days", isoFromNow(10 * DAY), "relative"),
    row("In two hours", isoFromNow(2 * 60 * MINUTE + MINUTE), "relative"),
    row("In six days", isoFromNow(6 * DAY + MINUTE), "relative"),
    row("Next year", isoFromNow(400 * DAY), "relative"),
  );

  const today = new Date();
  const calendarDay = (offset: number) =>
    new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + offset))
      .toISOString()
      .slice(0, 10);

  const DATES = block(
    "Calendar dates",
    row("Due", calendarDay(1), "relative"),
    row("Started", calendarDay(0), "relative"),
    row("Shipped", calendarDay(-2), "date"),
    row("Freeze", calendarDay(5), "datetime"),
  );

  const IN_HEADER = block(
    "Time in a header",
    header({
      title: [text("Nightly ledger job")],
      trailing: [time(isoFromNow(-34 * MINUTE), "relative")],
    }),
    uiText({ muted: true }, text("Next run "), time(isoFromNow(23 * 60 * MINUTE), "relative")),
  );

  const SERVER = block(
    "Times rendered before hydration",
    row("Relative", "2026-10-04T09:12:00Z", "relative"),
    row("Date", "2026-10-04", "date"),
  );
</script>

<Story name="Formats" args={{ tree: FORMATS }} />
<Story name="Formats, dark" args={{ tree: FORMATS }} parameters={DARK} />
<Story name="Relative past and future" args={{ tree: RELATIVE }} />
<Story name="Calendar dates" args={{ tree: DATES }} />
<Story name="In a header" args={{ tree: IN_HEADER }} />
<Story name="Before hydration" args={{ tree: SERVER, hydrationGate: true }} />
