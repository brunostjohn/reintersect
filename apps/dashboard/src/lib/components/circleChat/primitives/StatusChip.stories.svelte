<script module lang="ts">
  import type { StatusChip as StatusChipModel } from "$lib/components/circleChat/types";
  import { LOOP_PHASES } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { externalWaitAuthor } from "$lib/components/persons/personCardView";
  import {
    STORY_PROBABLE_PROCUREMENT_WAIT,
    STORY_PROBABLE_SEAT_WAIT,
    STORY_PROCUREMENT_WAIT,
    STORY_SEAT_WAIT,
  } from "$lib/components/persons/personStoryFixtures";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import {
    HAND_SET_WAITING,
    KAI,
    LONG_CUSTOM,
    PERSON_SET,
    SET_BY_YOU,
    STATUSES,
    status,
    WAITING_FOR_ANSWER,
    WAITING_ON_GROUP,
    WAITING_ON_YOU,
  } from "./primitiveStoryFixtures";
  import StatusChip from "./StatusChip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Status chip",
    component: StatusChip,
    parameters: { layout: "fullscreen" },
  });

  const SIZES = ["line", "row", "card"] as const;

  const WAITING_VARIANTS: ReadonlyArray<{ name: string; status: StatusChipModel }> = [
    { name: "One person", status: STATUSES.waiting },
    { name: "You", status: WAITING_ON_YOU },
    { name: "A group", status: WAITING_ON_GROUP },
    { name: "Asked the room", status: WAITING_FOR_ANSWER },
    { name: "Set by hand, nobody named", status: HAND_SET_WAITING },
  ];

  const EXTERNAL_VARIANTS: ReadonlyArray<{ name: string; status: StatusChipModel }> = [
    {
      name: "Someone outside",
      status: status({ phase: "waiting", waitingOn: [externalWaitAuthor(STORY_SEAT_WAIT)] }),
    },
    {
      name: "Two people outside",
      status: status({
        phase: "waiting",
        waitingOn: [
          externalWaitAuthor(STORY_SEAT_WAIT),
          externalWaitAuthor(STORY_PROCUREMENT_WAIT),
        ],
      }),
    },
    {
      name: "A member first, then someone outside",
      status: status({ phase: "waiting", waitingOn: [KAI, externalWaitAuthor(STORY_SEAT_WAIT)] }),
    },
  ];

  const PROBABLE_VARIANTS: ReadonlyArray<{ name: string; status: StatusChipModel }> = [
    {
      name: "Probably someone outside",
      status: status({
        phase: "waiting",
        waitingOn: [externalWaitAuthor(STORY_PROBABLE_SEAT_WAIT)],
      }),
    },
    {
      name: "Probably the first of two outside",
      status: status({
        phase: "waiting",
        waitingOn: [
          externalWaitAuthor(STORY_PROBABLE_SEAT_WAIT),
          externalWaitAuthor(STORY_PROCUREMENT_WAIT),
        ],
      }),
    },
    {
      name: "Sure of the first, the second probable",
      status: status({
        phase: "waiting",
        waitingOn: [
          externalWaitAuthor(STORY_SEAT_WAIT),
          externalWaitAuthor(STORY_PROBABLE_PROCUREMENT_WAIT),
        ],
      }),
    },
    {
      name: "A member first, then someone probable",
      status: status({
        phase: "waiting",
        waitingOn: [KAI, externalWaitAuthor(STORY_PROBABLE_SEAT_WAIT)],
      }),
    },
  ];

  const SETTERS: ReadonlyArray<{ name: string; status: StatusChipModel }> = [
    { name: "Set by Reintersect", status: STATUSES.doing },
    { name: "Generated status, set by Mira", status: PERSON_SET },
    { name: "Set by you, no message behind it", status: SET_BY_YOU },
    { name: "Quiet, no message behind it", status: STATUSES.quiet },
  ];

  const ENGAGEMENT: ReadonlyArray<{ name: string; status: StatusChipModel }> = [
    { name: "Discussing, engaged", status: STATUSES.discussing },
    {
      name: "Discussing, not engaged yet (no chip)",
      status: { ...STATUSES.discussing, engaged: false },
    },
    { name: "Quiet, not engaged yet", status: { ...STATUSES.quiet, engaged: false } },
    { name: "Waiting, not engaged yet", status: { ...STATUSES.waiting, engaged: false } },
  ];

  const CUSTOM_ICONS: ReadonlyArray<{ name: string; status: StatusChipModel }> = [
    { name: "Reviewing, eye", status: status({ phase: "doing", label: "Reviewing", icon: "eye" }) },
    {
      name: "Waiting on legal, scale",
      status: status({ phase: "waiting", label: "Waiting on legal", icon: "scale" }),
    },
    {
      name: "Shipped, rocket",
      status: status({ phase: "done", label: "Shipped", icon: "rocket" }),
    },
    {
      name: "No icon, phase glyph",
      status: status({ phase: "doing", label: "Reviewing", icon: null }),
    },
  ];

  const openWhy = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.hover(within(canvasElement).getByRole("button", { name: "Waiting on Kai" }));
    await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
      { name: "Why this status" },
      { timeout: 3000 },
    );
  };
</script>

{#snippet everyPhase(theme: StoryTheme | undefined)}
  <PrimitiveStoryFrame {theme}>
    {#each SIZES as size (size)}
      <div class="flex flex-col gap-2">
        <p class="text-xs font-medium text-muted-foreground">{size}</p>
        <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
          {#each LOOP_PHASES as phase (phase)}
            <StatusChip status={STATUSES[phase]} {size} />
          {/each}
        </div>
      </div>
    {/each}
  </PrimitiveStoryFrame>
{/snippet}

{#snippet variants(
  rows: ReadonlyArray<{ name: string; status: StatusChipModel }>,
  theme: StoryTheme | undefined,
)}
  <PrimitiveStoryFrame {theme}>
    <div class="grid grid-cols-[12rem_repeat(3,minmax(0,1fr))] items-center gap-x-4 gap-y-3">
      {#each rows as row (row.name)}
        <p class="text-xs text-muted-foreground">{row.name}</p>
        {#each SIZES as size (size)}
          <span class="flex min-w-0"><StatusChip status={row.status} {size} /></span>
        {/each}
      {/each}
    </div>
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Every phase">{@render everyPhase(undefined)}</Story>

<Story asChild name="Every phase, dark">{@render everyPhase("dark")}</Story>

<Story asChild name="Every phase, light">{@render everyPhase("light")}</Story>

<Story asChild name="Machine and person set, dark">{@render variants(SETTERS, "dark")}</Story>

<Story asChild name="Not engaged yet, dark">{@render variants(ENGAGEMENT, "dark")}</Story>

<Story asChild name="Not engaged yet, light">{@render variants(ENGAGEMENT, "light")}</Story>

<Story asChild name="Custom icons, dark">{@render variants(CUSTOM_ICONS, "dark")}</Story>

<Story asChild name="Custom icons, light">{@render variants(CUSTOM_ICONS, "light")}</Story>

<Story asChild name="Waiting on, dark">{@render variants(WAITING_VARIANTS, "dark")}</Story>

<Story asChild name="Waiting on, light">{@render variants(WAITING_VARIANTS, "light")}</Story>

<Story asChild name="Waiting on someone outside, dark">
  {@render variants(EXTERNAL_VARIANTS, "dark")}
</Story>

<Story asChild name="Waiting on someone outside, light">
  {@render variants(EXTERNAL_VARIANTS, "light")}
</Story>

<Story asChild name="Probably waiting on someone outside, dark">
  {@render variants(PROBABLE_VARIANTS, "dark")}
</Story>

<Story asChild name="Probably waiting on someone outside, light">
  {@render variants(PROBABLE_VARIANTS, "light")}
</Story>

<Story asChild name="Long labels, narrow container, dark">
  <PrimitiveStoryFrame theme="dark" width="narrow">
    {#each SIZES as size (size)}
      <div class="flex min-w-0 px-4">
        <StatusChip status={LONG_CUSTOM} {size} class="max-w-full" />
      </div>
      <div class="flex min-w-0 px-4">
        <StatusChip status={WAITING_ON_GROUP} {size} class="max-w-full" />
      </div>
    {/each}
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Hover shows why" play={openWhy}>
  <PrimitiveStoryFrame>
    <StatusChip status={STATUSES.waiting} size="row" onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Why open, person set, dark">
  <PrimitiveStoryFrame theme="dark">
    <StatusChip status={PERSON_SET} size="row" open onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Why open, waiting for an answer, dark">
  <PrimitiveStoryFrame theme="dark">
    <StatusChip status={WAITING_FOR_ANSWER} size="row" open onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Why open, waiting for an answer, light">
  <PrimitiveStoryFrame theme="light">
    <StatusChip status={WAITING_FOR_ANSWER} size="row" open onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Why open, waiting set by hand, dark">
  <PrimitiveStoryFrame theme="dark">
    <StatusChip status={HAND_SET_WAITING} size="row" open onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Why open, waiting set by hand, light">
  <PrimitiveStoryFrame theme="light">
    <StatusChip status={HAND_SET_WAITING} size="row" open onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Why open, light">
  <PrimitiveStoryFrame theme="light">
    <StatusChip status={STATUSES.agreed} size="row" open onjump={() => {}} />
  </PrimitiveStoryFrame>
</Story>

<Story asChild name="Why open, custom icon, dark">
  <PrimitiveStoryFrame theme="dark">
    <StatusChip
      status={{ ...PERSON_SET, label: "Reviewing", icon: "eye" }}
      size="row"
      open
      onjump={() => {}}
    />
  </PrimitiveStoryFrame>
</Story>
