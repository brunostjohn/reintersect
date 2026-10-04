<script module lang="ts">
  import type { DoorwayMedia, DoorwayPerson } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import JoinTransitionPlayground from "$lib/components/calls/route/JoinTransitionPlayground.svelte";
  import { STORY_DEVICES, STORY_NOW } from "$lib/components/calls/stories/fixtures";
  import CallPreview from "./CallPreview.svelte";
  import { STORY_EXTERNAL_PERSON, STORY_PEOPLE, storyMedia } from "./storyStream";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  interface DoorwayOptions {
    people?: readonly DoorwayPerson[];
    media?: DoorwayMedia;
    scheduledFor?: number | null;
    closed?: boolean;
    joining?: boolean;
    callTitle?: string | null;
    light?: boolean;
    joinFailed?: boolean;
    readOnly?: boolean;
    connected?: "live" | "detached";
  }

  const CONNECTED_PEOPLE = [STORY_EXTERNAL_PERSON, ...STORY_PEOPLE.slice(0, 1)];

  const expectDetachedDoorway = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.connect_calls_doorway_detached())).toBeTruthy();
    await expect(canvas.queryByRole("button", { name: m.calls_doorway_join_now() })).toBeNull();
  };

  const expectReadOnlyDoorway = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByRole("link", { name: m.calls_doorway_back_to_conversation() }),
    ).toBeTruthy();
    await expect(canvas.queryByRole("button", { name: m.calls_doorway_join_now() })).toBeNull();
    await expect(canvas.queryByRole("button", { name: m.common_actions_copy_link() })).toBeNull();
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call preview",
    component: CallPreview,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet doorway(options: DoorwayOptions)}
  <JoinTransitionPlayground people={STORY_PEOPLE} {...options} />
{/snippet}

<Story asChild name="People in">{@render doorway({})}</Story>

<Story asChild name="One person in">{@render doorway({ people: STORY_PEOPLE.slice(0, 1) })}</Story>

<Story asChild name="Nobody in">{@render doorway({ people: [] })}</Story>

<Story asChild name="Call title">
  {@render doorway({ callTitle: "Beta pricing review", people: [] })}
</Story>

<Story asChild name="Chip top right">
  {@render doorway({ callTitle: "Beta pricing review" })}
</Story>

<Story asChild name="Presence top right">{@render doorway({ people: [] })}</Story>

<Story asChild name="Light people in">{@render doorway({ light: true })}</Story>

<Story asChild name="Light nobody in">{@render doorway({ people: [], light: true })}</Story>

<Story asChild name="Too early">
  {@render doorway({ people: [], scheduledFor: STORY_NOW + 3 * 60 * 60_000 })}
</Story>

<Story asChild name="Ended">{@render doorway({ closed: true })}</Story>

<Story asChild name="Read-only connected copy, live" play={expectReadOnlyDoorway}>
  {@render doorway({ readOnly: true })}
</Story>

<Story asChild name="Read-only connected copy, too early" play={expectReadOnlyDoorway}>
  {@render doorway({ readOnly: true, people: [], scheduledFor: STORY_NOW + 3 * 60 * 60_000 })}
</Story>

<Story asChild name="Phone read-only connected copy" globals={PHONE} play={expectReadOnlyDoorway}>
  {@render doorway({ readOnly: true })}
</Story>

<Story asChild name="Permission denied">
  {@render doorway({
    media: storyMedia({
      stream: null,
      permissionDenied: true,
      choice: { mic: false, cam: false, deviceIds: STORY_DEVICES.active },
    }),
  })}
</Story>

<Story asChild name="Camera off">
  {@render doorway({ media: storyMedia({ choice: { mic: true, cam: false, deviceIds: STORY_DEVICES.active } }) })}
</Story>

<Story asChild name="Joining">{@render doorway({ joining: true })}</Story>

<Story asChild name="Light joining">{@render doorway({ joining: true, light: true })}</Story>

<Story asChild name="Join failed">{@render doorway({ joinFailed: true })}</Story>

<Story asChild name="Phone people in" globals={PHONE}>{@render doorway({})}</Story>

<Story asChild name="Phone joining" globals={PHONE}>{@render doorway({ joining: true })}</Story>

<Story asChild name="Phone light joining" globals={PHONE}>
  {@render doorway({ joining: true, light: true })}
</Story>

<Story asChild name="Phone nobody in" globals={PHONE}>{@render doorway({ people: [] })}</Story>

<Story asChild name="Phone join failed" globals={PHONE}>
  {@render doorway({ joinFailed: true })}
</Story>

<Story asChild name="Phone call title" globals={PHONE}>
  {@render doorway({ callTitle: "Beta pricing review" })}
</Story>

<Story asChild name="Phone light people in" globals={PHONE}>
  {@render doorway({ light: true })}
</Story>

<Story asChild name="Phone too early" globals={PHONE}>
  {@render doorway({ people: [], scheduledFor: STORY_NOW + 3 * 60 * 60_000 })}
</Story>

<Story asChild name="Phone ended" globals={PHONE}>{@render doorway({ closed: true })}</Story>

<Story asChild name="Phone permission denied" globals={PHONE}>
  {@render doorway({
    media: storyMedia({
      stream: null,
      permissionDenied: true,
      choice: { mic: false, cam: false, deviceIds: STORY_DEVICES.active },
    }),
  })}
</Story>

<Story asChild name="Connected call hosted by another workspace">
  {@render doorway({ connected: "live", people: CONNECTED_PEOPLE })}
</Story>

<Story asChild name="Connected call, no longer shared" play={expectDetachedDoorway}>
  {@render doorway({ connected: "detached", people: CONNECTED_PEOPLE })}
</Story>

<Story asChild name="Phone connected call, no longer shared" globals={PHONE}>
  {@render doorway({ connected: "detached", people: CONNECTED_PEOPLE })}
</Story>
