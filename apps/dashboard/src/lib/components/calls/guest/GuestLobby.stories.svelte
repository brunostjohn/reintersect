<script module lang="ts">
  import type { GuestDoorStatus } from "$lib/components/calls/guestRoute.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_EXTERNAL_PERSON, STORY_PEOPLE } from "$lib/components/calls/preview/storyStream";
  import { STORY_NOW } from "$lib/components/calls/stories/fixtures";
  import GuestDoorway from "./GuestDoorway.svelte";
  import GuestDoorwayPlayground from "./GuestDoorwayPlayground.svelte";
  import { PHONE_GLOBALS, PRIYA } from "./guestStoryFrame";

  const LONG_CALL_TITLE =
    "Northwind onboarding, pricing walkthrough and the security questionnaire";

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Guest lobby",
    component: GuestDoorway,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet lobby(status: GuestDoorStatus, scheduledFor: number | null = null)}
  <GuestDoorwayPlayground
    {status}
    callTitle="Northwind onboarding"
    people={status === "lobby" || status === "scheduled" ? [] : STORY_PEOPLE.slice(0, 2)}
    {scheduledFor}
    waitingSince={Date.now() - 42_000}
    details={PRIYA}
  />
{/snippet}

<Story asChild name="Lobby">{@render lobby("lobby")}</Story>

<Story asChild name="Scheduled">{@render lobby("scheduled", STORY_NOW + 45 * 60_000)}</Story>

<Story asChild name="Joining">{@render lobby("joining")}</Story>

<Story asChild name="Ended">{@render lobby("ended")}</Story>

<Story asChild name="Removed">{@render lobby("removed")}</Story>

<Story asChild name="Join failed">
  <GuestDoorwayPlayground
    status="ready"
    callTitle="Northwind onboarding"
    people={STORY_PEOPLE.slice(0, 2)}
    details={PRIYA}
    joinFailed
  />
</Story>

<Story asChild name="Phone lobby" globals={PHONE_GLOBALS}>{@render lobby("lobby")}</Story>

<Story asChild name="Phone joining" globals={PHONE_GLOBALS}>{@render lobby("joining")}</Story>

<Story asChild name="Phone scheduled" globals={PHONE_GLOBALS}>
  {@render lobby("scheduled", STORY_NOW + 45 * 60_000)}
</Story>

<Story asChild name="Phone ended" globals={PHONE_GLOBALS}>{@render lobby("ended")}</Story>

<Story asChild name="Phone join failed" globals={PHONE_GLOBALS}>
  <GuestDoorwayPlayground
    status="ready"
    callTitle="Northwind onboarding"
    people={STORY_PEOPLE.slice(0, 2)}
    details={PRIYA}
    joinFailed
  />
</Story>

<Story asChild name="Ready, someone from a connected workspace is in">
  <GuestDoorwayPlayground
    status="ready"
    callTitle="Northwind onboarding"
    people={[STORY_EXTERNAL_PERSON, ...STORY_PEOPLE.slice(0, 1)]}
    details={PRIYA}
  />
</Story>

<Story asChild name="Ready with a long call title">
  <GuestDoorwayPlayground
    status="ready"
    callTitle={LONG_CALL_TITLE}
    people={STORY_PEOPLE.slice(0, 2)}
    details={PRIYA}
  />
</Story>

<Story asChild name="Phone ready with a long call title" globals={PHONE_GLOBALS}>
  <GuestDoorwayPlayground
    status="ready"
    callTitle={LONG_CALL_TITLE}
    people={STORY_PEOPLE.slice(0, 2)}
    details={PRIYA}
  />
</Story>
