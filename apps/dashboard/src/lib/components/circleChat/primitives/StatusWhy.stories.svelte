<script module lang="ts">
  import type { CitedMessage, StatusChip } from "$lib/components/circleChat/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import {
    ADA,
    cited,
    LONG_CUSTOM,
    STATUSES,
    TYPING_WHY,
    WAITING_ON_GROUP,
  } from "./primitiveStoryFixtures";
  import StatusWhy from "./StatusWhy.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Primitives/Why card",
    component: StatusWhy,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const LONG_MESSAGE = cited({
    author: ADA,
    snippet:
      "ok so Northwind's procurement person called back. they need their own legal team to read our DPA before anyone signs, and their legal team is apparently two people and one of them is on leave until November. I said we'd send a shorter security summary in the meantime so the pilot isn't blocked, but honestly this could take weeks",
    minutes: 60 * 3,
  });
</script>

{#snippet opened(
  status: StatusChip | undefined,
  source: CitedMessage | null,
  theme: StoryTheme,
)}
  <PrimitiveStoryFrame {theme}>
    <StatusWhy label="Why this status" cited={source} {status} open onjump={() => {}}>
      {#snippet trigger(props)}
        <button {...props} type="button" class="w-fit text-xs text-muted-foreground">
          Trigger
        </button>
      {/snippet}
    </StatusWhy>
  </PrimitiveStoryFrame>
{/snippet}

{#snippet summarised(source: CitedMessage | null, theme: StoryTheme)}
  <PrimitiveStoryFrame {theme}>
    <StatusWhy label="Why this changed" cited={source} open onjump={() => {}}>
      {#snippet summary()}
        <div class="flex min-w-0 flex-col gap-1" data-why-summary-story="">
          <p class="text-[13px] font-medium leading-5 text-foreground">
            A caller's own first lines
          </p>
          <p class="text-[13px] leading-5 text-muted-foreground">
            They take the place of the status line and the machine-written label.
          </p>
        </div>
      {/snippet}

      {#snippet trigger(props)}
        <button {...props} type="button" class="w-fit text-xs text-muted-foreground">
          Trigger
        </button>
      {/snippet}
    </StatusWhy>
  </PrimitiveStoryFrame>
{/snippet}

<Story asChild name="Status set by Reintersect, dark">
  {@render opened(STATUSES.waiting, TYPING_WHY, "dark")}
</Story>

<Story asChild name="Status set by Reintersect, light">
  {@render opened(STATUSES.waiting, TYPING_WHY, "light")}
</Story>

<Story asChild name="Waiting on a group, dark">
  {@render opened(WAITING_ON_GROUP, TYPING_WHY, "dark")}
</Story>

<Story asChild name="Generated status, long message, dark">
  {@render opened(LONG_CUSTOM, LONG_MESSAGE, "dark")}
</Story>

<Story asChild name="No message behind it, dark"
  >{@render opened(STATUSES.quiet, null, "dark")}</Story
>

<Story asChild name="Where it stands, dark">{@render opened(undefined, TYPING_WHY, "dark")}</Story>

<Story asChild name="Where it stands, light"
  >{@render opened(undefined, TYPING_WHY, "light")}</Story
>

<Story asChild name="Phone drawer, dark" globals={PHONE}>
  {@render opened(STATUSES.agreed, STATUSES.agreed.why, "dark")}
</Story>

<Story asChild name="Caller's summary, dark"> {@render summarised(TYPING_WHY, "dark")} </Story>

<Story asChild name="Caller's summary, light"> {@render summarised(TYPING_WHY, "light")} </Story>

<Story asChild name="Caller's summary, no message behind it">
  {@render summarised(null, "dark")}
</Story>
