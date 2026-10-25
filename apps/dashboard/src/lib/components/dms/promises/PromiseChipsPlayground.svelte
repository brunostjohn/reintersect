<script module lang="ts">
  import type { PromiseCitedRef } from "./promiseMachine";
  import type { ChatPromise } from "./promises";
  import {
    DM_STORY_NOW,
    DM_STORY_PARTNER,
    DM_STORY_VIEWER,
    dmStoryMessage,
    dmViewFor,
  } from "$lib/components/dms/dmStoryFixtures";

  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;

  interface ChipCase {
    readonly note: string;
    readonly promise: ChatPromise;
  }

  const chip = (id: string, overrides: Partial<ChatPromise>): ChatPromise => ({
    id,
    messageId: `message-${id}`,
    text: "Send the signed venue contract",
    dueAt: null,
    ownerName: "Alex",
    own: false,
    state: "open",
    machine: null,
    canReopen: false,
    probable: false,
    ...overrides,
  });

  const SENT = dmStoryMessage({
    id: "sheet-sent",
    from: DM_STORY_PARTNER,
    at: DM_STORY_NOW - 3 * HOUR,
    text: "Signed contract is in your inbox, both copies.",
  });

  const HEADCOUNT = dmStoryMessage({
    id: "sheet-headcount",
    from: DM_STORY_PARTNER,
    at: DM_STORY_NOW - 5 * HOUR,
    text: "Final count is twenty four, so we all fit in the cars.",
  });

  const cited = (messageId: string): PromiseCitedRef => ({
    source: "dm",
    messageId,
    personId: DM_STORY_PARTNER.id,
  });

  const CITED_VIEW = dmViewFor({ state: "populated", messages: [SENT, HEADCOUNT] });

  const CASES: ReadonlyArray<ChipCase> = [
    {
      note: "Yours, with a date",
      promise: chip("own-day", { own: true, dueAt: DM_STORY_NOW + 3 * DAY }),
    },
    {
      note: "Yours, due later today",
      promise: chip("own-today", { own: true, dueAt: DM_STORY_NOW + 2 * HOUR }),
    },
    { note: "Yours, no date", promise: chip("own-open", { own: true }) },
    {
      note: "Yours, was due two days ago",
      promise: chip("own-overdue", { own: true, dueAt: DM_STORY_NOW - 2 * DAY }),
    },
    {
      note: "Theirs, due tomorrow",
      promise: chip("their-tomorrow", { dueAt: DM_STORY_NOW + DAY }),
    },
    {
      note: "Theirs, further out",
      promise: chip("their-date", { dueAt: DM_STORY_NOW + 20 * DAY }),
    },
    { note: "Theirs, no date", promise: chip("their-open", {}) },
    {
      note: "Theirs, was due yesterday (reads as the weekday)",
      promise: chip("their-overdue", { dueAt: DM_STORY_NOW - DAY }),
    },
    { note: "Done", promise: chip("own-done", { own: true, state: "done" }) },
    { note: "Dropped", promise: chip("own-dropped", { own: true, state: "dropped" }) },
    {
      note: "Marked done by Reintersect, with the line that showed it",
      promise: chip("machine-done", {
        state: "done",
        dueAt: DM_STORY_NOW + DAY,
        canReopen: true,
        machine: { kind: "done", at: SENT.createdAt + 120_000, cited: cited(SENT.id) },
      }),
    },
    {
      note: "Removed by Reintersect, the condition never came true",
      promise: chip("machine-removed", {
        own: true,
        text: "Book the minibus",
        state: "dropped",
        dueAt: DM_STORY_NOW + 2 * DAY,
        canReopen: true,
        machine: {
          kind: "removed",
          at: HEADCOUNT.createdAt + 120_000,
          cited: cited(HEADCOUNT.id),
          reason: "conditional",
        },
      }),
    },
    {
      note: "Removed by Reintersect as a joke, no line to point to",
      promise: chip("machine-joke", {
        text: "Eat my hat",
        state: "dropped",
        canReopen: true,
        machine: { kind: "removed", at: DM_STORY_NOW - 4 * HOUR, cited: null, reason: "joke" },
      }),
    },
    {
      note: "Marked done by Reintersect, not yours to undo",
      promise: chip("machine-bystander", {
        state: "done",
        dueAt: DM_STORY_NOW + DAY,
        machine: { kind: "done", at: DM_STORY_NOW - 26 * HOUR, cited: null },
      }),
    },
    {
      note: "Yours, date moved by Reintersect",
      promise: chip("moved-own", {
        own: true,
        dueAt: DM_STORY_NOW + 5 * DAY,
        machine: {
          kind: "moved",
          at: DM_STORY_NOW - HOUR,
          cited: null,
          fromDueAt: DM_STORY_NOW + 3 * DAY,
        },
      }),
    },
    {
      note: "Theirs, date moved by Reintersect",
      promise: chip("moved-their", {
        dueAt: DM_STORY_NOW + 3 * DAY,
        machine: {
          kind: "moved",
          at: DM_STORY_NOW - HOUR,
          cited: null,
          fromDueAt: DM_STORY_NOW + DAY,
        },
      }),
    },
    {
      note: "Theirs, date added by Reintersect",
      promise: chip("moved-dated", {
        dueAt: DM_STORY_NOW + 2 * DAY,
        machine: { kind: "moved", at: DM_STORY_NOW - HOUR, cited: null, fromDueAt: null },
      }),
    },
    {
      note: "Yours, date taken off by Reintersect",
      promise: chip("moved-undated", {
        own: true,
        machine: {
          kind: "moved",
          at: DM_STORY_NOW - HOUR,
          cited: null,
          fromDueAt: DM_STORY_NOW + DAY,
        },
      }),
    },
  ];

  const PROBABLE_CASES: ReadonlyArray<ChipCase> = [
    {
      note: "Yours from a guessed voice, with a date",
      promise: chip("probable-own-day", {
        own: true,
        dueAt: DM_STORY_NOW + 3 * DAY,
        probable: true,
      }),
    },
    {
      note: "Yours from a guessed voice, no date",
      promise: chip("probable-own-open", { own: true, probable: true }),
    },
    {
      note: "Theirs from a guessed voice, due tomorrow",
      promise: chip("probable-their-tomorrow", { dueAt: DM_STORY_NOW + DAY, probable: true }),
    },
    {
      note: "Theirs from a guessed voice, was due yesterday",
      promise: chip("probable-their-overdue", { dueAt: DM_STORY_NOW - DAY, probable: true }),
    },
    {
      note: "Theirs from a guessed voice, no date",
      promise: chip("probable-their-open", { probable: true }),
    },
  ];
</script>

<script lang="ts">
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import PromiseChip from "./PromiseChip.svelte";

  interface Props {
    probable?: boolean;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const { probable = false, theme, width = "column" }: Props = $props();

  let changed = $state<Record<string, Partial<ChatPromise>>>({});

  const cases = $derived(probable ? PROBABLE_CASES : CASES);
</script>

<ChatStoryProvider viewFor={CITED_VIEW} memberId={DM_STORY_VIEWER.id} {theme} {width}>
  <ul class="flex flex-col gap-3 p-4" data-promise-chips-story="">
    {#each cases as { note, promise } (promise.id)}
      {@const shown = { ...promise, ...changed[promise.id] }}
      <li class="flex min-h-6 items-center gap-4">
        <span class="w-56 shrink-0 text-xs text-muted-foreground">{note}</span>
        <PromiseChip
          promise={shown}
          now={DM_STORY_NOW}
          onDone={() => (changed[promise.id] = { state: "done" })}
          onDrop={() => (changed[promise.id] = { state: "dropped" })}
          onReopen={() => (changed[promise.id] = { state: "open", machine: null })}
          onjump={() => undefined}
        />
      </li>
    {/each}
  </ul>
</ChatStoryProvider>
