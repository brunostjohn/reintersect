<script module lang="ts">
  import type { CallParticipantView } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import {
    AGENT_PARTICIPANT,
    GUEST_PARTICIPANT,
    makeParticipant,
    STORY_PENDING_AVATAR,
    STORY_TRANSFORMED_AVATAR,
    storyAwayUntil,
  } from "$lib/components/calls/stories/fixtures";
  import {
    ROOM_SELF,
    ROOM_VOICES,
    ROOM_VOICES_WITH_SUGGESTION,
  } from "$lib/components/calls/stories/roomFixtures";
  import { storyTrack } from "$lib/components/calls/stories/storyTrack";
  import ParticipantTile from "./ParticipantTile.svelte";
  import ParticipantTileAwayPlayground from "./ParticipantTileAwayPlayground.svelte";
  import ParticipantTileNotePlayground from "./ParticipantTileNotePlayground.svelte";
  import TileRoomPlayground from "./TileRoomPlayground.svelte";

  const member = makeParticipant({ identity: "member:grace", name: "Grace Hopper" });
  const onCamera = { ...member, cameraTrack: storyTrack({ hue: 210 }), camEnabled: true };
  const onPin = () => undefined;
  const away = { ...member, micEnabled: false, awayUntilMs: storyAwayUntil() };
  const self = { ...member, identity: "member:self", name: "Ada Lovelace", isLocal: true };
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const roomDevice = { ...ROOM_SELF, isLocal: false, isSpeaking: true };
  const roomOnCamera = { ...roomDevice, cameraTrack: storyTrack({ hue: 30 }), camEnabled: true };
  const PHONE_WIDTHS = ["w-full", "w-[187px]", "w-[150px]"];
  const roomQuiet = { ...roomDevice, isSpeaking: false };

  const openRoomVoices = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(await within(canvasElement).findByLabelText(/people in/i));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Participant tile",
    component: ParticipantTile,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet tile(participant = member, size: "grid" | "strip" | "spotlight" = "grid", pinned = false)}
  <CallStoryFrame class="p-6">
    <ParticipantTile
      {participant}
      {pinned}
      {size}
      {onPin}
      class={size === "strip" ? "w-48" : "w-[480px]"}
    />
  </CallStoryFrame>
{/snippet}

{#snippet phoneTiles(participant: CallParticipantView)}
  <CallStoryFrame class="flex flex-col items-start gap-3 p-6">
    {#each PHONE_WIDTHS as width (width)}
      <ParticipantTile {participant} pinned={false} {onPin} class={width} />
    {/each}
  </CallStoryFrame>
{/snippet}

<Story asChild name="Camera on">{@render tile(onCamera)}</Story>

<Story asChild name="Camera off member">{@render tile()}</Story>

<Story asChild name="Avatar ladder"
  >{@render tile({ ...member, ...STORY_TRANSFORMED_AVATAR })}</Story
>

<Story asChild name="Avatar awaiting transform">
  {@render tile({ ...member, ...STORY_PENDING_AVATAR })}
</Story>

<Story asChild name="Avatar ladder strip">
  {@render tile({ ...member, ...STORY_TRANSFORMED_AVATAR }, "strip")}
</Story>

<Story asChild name="Local participant">
  {@render tile({ ...onCamera, isLocal: true, identity: "member:self", name: "Ada Lovelace" })}
</Story>

<Story asChild name="Guest">{@render tile(GUEST_PARTICIPANT)}</Story>

<Story asChild name="Agent">{@render tile(AGENT_PARTICIPANT)}</Story>

<Story asChild name="Speaking">{@render tile({ ...member, isSpeaking: true })}</Story>

<Story asChild name="Muted">{@render tile({ ...member, micEnabled: false })}</Story>

<Story asChild name="Poor quality">{@render tile({ ...member, quality: "poor" })}</Story>

<Story asChild name="Connection lost">
  {@render tile({ ...member, micEnabled: false, quality: "lost" })}
</Story>

<Story asChild name="Pinned">{@render tile(member, "grid", true)}</Story>

<Story asChild name="Strip">{@render tile({ ...member, micEnabled: false }, "strip")}</Story>

<Story asChild name="Spotlight">{@render tile(onCamera, "spotlight")}</Story>

<Story asChild name="Away">{@render tile(away)}</Story>

<Story asChild name="Away with an avatar">
  {@render tile({ ...away, ...STORY_TRANSFORMED_AVATAR })}
</Story>

<Story asChild name="Away guest">
  {@render tile({ ...GUEST_PARTICIPANT, micEnabled: false, awayUntilMs: storyAwayUntil() })}
</Story>

<Story asChild name="Away strip">{@render tile(away, "strip")}</Story>

<Story asChild name="Away time passed">
  {@render tile({ ...member, awayUntilMs: Date.now() - 60_000 })}
</Story>

<Story asChild name="You are away">
  <ParticipantTileAwayPlayground participant={self} untilMs={storyAwayUntil()} />
</Story>

<Story asChild name="You are away strip">
  <ParticipantTileAwayPlayground participant={self} untilMs={storyAwayUntil()} size="strip" />
</Story>

<Story asChild name="Away on a phone" globals={PHONE}>{@render phoneTiles(away)}</Story>

<Story asChild name="Away guest on a phone" globals={PHONE}>
  {@render phoneTiles({ ...GUEST_PARTICIPANT, micEnabled: false, awayUntilMs: storyAwayUntil() })}
</Story>

<Story asChild name="You are away on a phone" globals={PHONE}>
  <ParticipantTileAwayPlayground
    participant={self}
    untilMs={storyAwayUntil()}
    widths={PHONE_WIDTHS}
  />
</Story>

<Story asChild name="You are away on camera on a phone" globals={PHONE}>
  <ParticipantTileAwayPlayground
    participant={{ ...self, cameraTrack: onCamera.cameraTrack, camEnabled: true }}
    untilMs={storyAwayUntil()}
    widths={PHONE_WIDTHS}
  />
</Story>

<Story asChild name="Noted for someone">
  <ParticipantTileNotePlayground participant={member} />
</Story>

<Story asChild name="Noted on camera">
  <ParticipantTileNotePlayground participant={onCamera} />
</Story>

<Story asChild name="Noted without a name">
  <ParticipantTileNotePlayground participant={member} text="Note for later: ship the checklist." />
</Story>

<Story asChild name="Noted strip">
  <ParticipantTileNotePlayground participant={member} size="strip" />
</Story>

<Story asChild name="Room device, camera off">
  <TileRoomPlayground participant={roomDevice} voices={ROOM_VOICES} />
</Story>

<Story asChild name="Room device before anyone speaks">
  <TileRoomPlayground participant={roomQuiet} voices={[]} />
</Story>

<Story asChild name="Room device before anyone speaks, voices open" play={openRoomVoices}>
  <TileRoomPlayground participant={roomQuiet} voices={[]} />
</Story>

<Story asChild name="Room device, camera on">
  <TileRoomPlayground participant={roomOnCamera} voices={ROOM_VOICES} />
</Story>

<Story asChild name="Room device with a might be voice">
  <TileRoomPlayground participant={roomOnCamera} voices={ROOM_VOICES_WITH_SUGGESTION} />
</Story>

<Story asChild name="Room device sharing">
  <TileRoomPlayground
    participant={{ ...roomOnCamera, screenTrack: storyTrack({ hue: 120 }) }}
    voices={ROOM_VOICES}
  />
</Story>

<Story asChild name="Room device strip">
  <TileRoomPlayground participant={roomOnCamera} voices={ROOM_VOICES} size="strip" />
</Story>
