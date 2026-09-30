<script module lang="ts">
  import type { GuestDoorStatus } from "$lib/components/calls/guestRoute.svelte";
  import type { DoorwayPerson } from "$lib/components/calls/preview/types";
  import type { GuestEntryDetails } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_PEOPLE } from "$lib/components/calls/preview/storyStream";
  import { STORY_NOW } from "$lib/components/calls/stories/fixtures";
  import GuestDoorway from "./GuestDoorway.svelte";
  import GuestDoorwayPlayground from "./GuestDoorwayPlayground.svelte";
  import { PHONE_GLOBALS, PRIYA } from "./guestStoryFrame";

  interface EntryOptions {
    status?: GuestDoorStatus;
    details?: GuestEntryDetails;
    people?: readonly DoorwayPerson[];
    scheduledFor?: number | null;
    error?: string | null;
  }

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Guest entry",
    component: GuestDoorway,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet entry(options: EntryOptions)}
  <GuestDoorwayPlayground {...options} />
{/snippet}

<Story asChild name="Ready">{@render entry({})}</Story>

<Story asChild name="Filled in">{@render entry({ details: PRIYA })}</Story>

<Story asChild name="Fields over the wall">
  {@render entry({ details: PRIYA, people: STORY_PEOPLE })}
</Story>

<Story asChild name="Nobody in">{@render entry({ people: [] })}</Story>

<Story asChild name="Scheduled">
  {@render entry({ people: [], scheduledFor: STORY_NOW + 3 * 60 * 60_000 })}
</Story>

<Story asChild name="Submitting">{@render entry({ status: "entering", details: PRIYA })}</Story>

<Story asChild name="Error">
  {@render entry({ details: PRIYA, error: "The call is full." })}
</Story>

<Story asChild name="Returning">{@render entry({ status: "ready", details: PRIYA })}</Story>

<Story asChild name="Phone" globals={PHONE_GLOBALS}>{@render entry({})}</Story>

<Story asChild name="Phone filled in" globals={PHONE_GLOBALS}>
  {@render entry({ details: PRIYA })}
</Story>

<Story asChild name="Phone fields over the wall" globals={PHONE_GLOBALS}>
  {@render entry({ details: PRIYA, people: STORY_PEOPLE })}
</Story>

<Story asChild name="Phone nobody in" globals={PHONE_GLOBALS}
  >{@render entry({ people: [] })}</Story
>
