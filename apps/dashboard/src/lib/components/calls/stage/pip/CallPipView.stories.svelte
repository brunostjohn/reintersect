<script module lang="ts">
  import type { CallParticipantView } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import { GUEST_PARTICIPANT, makeParticipants } from "$lib/components/calls/stories/fixtures";
  import { storyTrack, withCameras } from "$lib/components/calls/stories/storyTrack";
  import CallPipView from "./CallPipView.svelte";
  import CallPipViewPlayground from "./CallPipViewPlayground.svelte";

  const SCREEN = storyTrack({ hue: 250, width: 1440, height: 900 });

  const speaking = (participants: readonly CallParticipantView[], index: number) =>
    participants.map((participant, at) =>
      at === index ? { ...participant, isSpeaking: true } : participant,
    );

  const FOUR = speaking(withCameras([...makeParticipants(3), GUEST_PARTICIPANT]), 1);
  const SIX = speaking(withCameras(makeParticipants(6)), 2);
  const ALONE = withCameras(makeParticipants(1));
  const MUTED = FOUR.map((participant) =>
    participant.isLocal
      ? { ...participant, micEnabled: false, camEnabled: false, cameraTrack: null }
      : participant,
  );
  const PRESENTING = FOUR.map((participant, index) =>
    index === 2 ? { ...participant, screenTrack: SCREEN } : participant,
  );

  const room = (participants: readonly CallParticipantView[]) => new FakeCallRoom({ participants });

  const mutedRoom = () =>
    new FakeCallRoom({ participants: MUTED, local: { micEnabled: false, camEnabled: false } });

  const presentingRoom = () =>
    new FakeCallRoom({
      participants: PRESENTING,
      screenShare: { identity: PRESENTING[2]?.identity ?? "", track: SCREEN },
    });

  const selfPresentingRoom = () =>
    new FakeCallRoom({
      participants: FOUR,
      screenShare: { identity: FOUR[0]?.identity ?? "", track: SCREEN },
    });

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Picture in picture",
    component: CallPipView,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Just you">
  <CallPipViewPlayground room={room(ALONE)} />
</Story>

<Story asChild name="Four people">
  <CallPipViewPlayground room={room(FOUR)} />
</Story>

<Story asChild name="More than four">
  <CallPipViewPlayground room={room(SIX)} />
</Story>

<Story asChild name="Someone presenting">
  <CallPipViewPlayground room={presentingRoom()} />
</Story>

<Story asChild name="You're presenting">
  <CallPipViewPlayground room={selfPresentingRoom()} />
</Story>

<Story asChild name="Muted">
  <CallPipViewPlayground room={mutedRoom()} />
</Story>

<Story asChild name="Large window">
  <CallPipViewPlayground room={room(FOUR)} width={560} height={420} />
</Story>

<Story asChild name="Small window">
  <CallPipViewPlayground room={room(FOUR)} width={220} height={180} />
</Story>
