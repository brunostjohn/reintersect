<script lang="ts">
  import type { DoorwayMedia, DoorwayPerson } from "$lib/components/calls/preview/types";
  import { m } from "@reintersect/copy/messages";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import GuestDoorway from "$lib/components/calls/guest/GuestDoorway.svelte";
  import { PRIYA } from "$lib/components/calls/guest/guestStoryFrame";
  import CallPreview from "$lib/components/calls/preview/CallPreview.svelte";
  import {
    STORY_PEOPLE,
    storyCameraStream,
    storyMedia,
  } from "$lib/components/calls/preview/storyStream";
  import CallStage from "$lib/components/calls/stage/CallStage.svelte";
  import NoticeCard from "$lib/components/calls/stage/NoticeCard.svelte";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import {
    makeParticipant,
    STORY_GUEST_META,
    STORY_META,
    STORY_NOW,
  } from "$lib/components/calls/stories/fixtures";
  import { storyStreamTrack, storyTrack } from "$lib/components/calls/stories/storyTrack";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import JoinTransition from "./JoinTransition.svelte";
  import { JOIN_ANIMATION_ID } from "./joinTransition";

  interface Props {
    connectMs?: number;
    lateTracks?: boolean;
    fails?: boolean;
    pauseAtMs?: number;
    autoJoinMs?: number;
    guest?: boolean;
    light?: boolean;
    people?: readonly DoorwayPerson[];
    callTitle?: string | null;
    media?: DoorwayMedia;
    scheduledFor?: number | null;
    closed?: boolean;
    joining?: boolean;
    joinFailed?: boolean;
    readOnly?: boolean;
    connected?: "live" | "detached";
  }

  const {
    connectMs = 900,
    lateTracks = false,
    fails = false,
    pauseAtMs,
    autoJoinMs,
    guest = false,
    light = false,
    people = STORY_PEOPLE.slice(0, 2),
    callTitle = null,
    media = storyMedia(),
    scheduledFor = null,
    closed = false,
    joining = false,
    joinFailed = false,
    readOnly = false,
    connected,
  }: Props = $props();

  const SELF = makeParticipant({
    identity: "member:self",
    name: "Ada Lovelace",
    isLocal: true,
    camEnabled: true,
  });
  const GRACE_TRACK = storyTrack({ hue: 200 });
  const noop = () => undefined;

  const viewerKind = $derived.by(() => {
    if (guest) return "guest";

    return connected === undefined ? "member" : "external";
  });

  const room = new FakeCallRoom({ phase: "connecting" });

  let phase = $state<"preview" | "connecting" | "in_call">(
    untrack(() => (joining ? "connecting" : "preview")),
  );
  let failed = $state(untrack(() => joinFailed));

  const guestStatus = $derived.by(() => {
    if (phase !== "preview") return "joining";
    if (failed) return "ready";

    return "lobby";
  });

  setIsPhoneContext();
  setStoryZero(() => ({ current: [], details: COMPLETE }));
  setSendKeyPreferencesContext("user-story");
  setMentionAdapter({ search: () => Promise.resolve([]) });

  const remotes = (graceTrack: boolean) =>
    people.map((person, index) =>
      makeParticipant({
        identity: person.identity,
        name: person.name,
        cameraTrack: graceTrack && index === 0 ? GRACE_TRACK : null,
        camEnabled: index === 0,
        micEnabled: index === 0,
      }),
    );

  const connect = () => {
    room.phase = "connected";
    room.joinedAtMs = Date.now();
    room.participants = [SELF, ...remotes(!lateTracks)];
    phase = "in_call";

    setTimeout(() => {
      if (phase !== "in_call") return;

      room.participants = [
        { ...SELF, cameraTrack: storyStreamTrack(storyCameraStream) },
        ...room.participants.slice(1),
      ];
    }, 250);

    if (lateTracks) {
      setTimeout(() => {
        if (phase !== "in_call") return;

        room.participants = [room.participants[0] ?? SELF, ...remotes(true)];
      }, 1200);
    }
  };

  const pauseMidFlight = (atMs: number) => {
    const animations = document
      .getAnimations()
      .filter((animation) => animation.id === JOIN_ANIMATION_ID);

    if (animations.length === 0) {
      requestAnimationFrame(() => pauseMidFlight(atMs));
      return;
    }

    for (const animation of animations) {
      animation.pause();
      animation.currentTime = atMs;
    }
  };

  const join = () => {
    phase = "connecting";
    failed = false;

    setTimeout(() => {
      if (!untrack(() => fails)) {
        connect();
        return;
      }

      phase = "preview";
      failed = true;
    }, connectMs);

    if (pauseAtMs !== undefined) requestAnimationFrame(() => pauseMidFlight(pauseAtMs));
  };

  const leave = () => {
    phase = "preview";
    room.phase = "connecting";
    room.joinedAtMs = null;
    room.participants = [];
  };

  $effect(() => {
    if (autoJoinMs === undefined || phase !== "preview" || failed) return;

    const timer = setTimeout(join, autoJoinMs);

    return () => clearTimeout(timer);
  });
</script>

{#snippet detachedNotice()}
  <NoticeCard class="pr-3">{m.connect_calls_doorway_detached()}</NoticeCard>
{/snippet}

<CallStoryFrame class={light ? "h-dvh" : "dark h-dvh"}>
  <JoinTransition live={phase === "in_call"}>
    {#snippet doorway()}
      {#if guest}
        <GuestDoorway
          status={guestStatus}
          meta={STORY_GUEST_META}
          callTitle={callTitle ?? "Northwind onboarding"}
          people={[]}
          presentCount={0}
          {media}
          scheduledFor={null}
          waitingSince={Date.now() - 42_000}
          details={PRIYA}
          error={null}
          now={() => STORY_NOW}
          onMediaChange={noop}
          onJoin={join}
          joinFailed={failed}
          onLeaveLobby={noop}
        />
      {:else}
        <CallPreview
          meta={STORY_META}
          {callTitle}
          {people}
          presentCount={people.length}
          {media}
          {scheduledFor}
          {closed}
          joining={phase !== "preview"}
          joinFailed={failed}
          conversationPath="/circles/launch/conversation/post"
          now={() => STORY_NOW}
          onMediaChange={noop}
          onJoin={readOnly || connected === "detached" ? undefined : join}
          onCopyLink={readOnly || connected !== undefined ? undefined : noop}
          aside={connected === "detached" ? detachedNotice : undefined}
        />
      {/if}
    {/snippet}

    {#snippet stage()}
      <CallStage
        {room}
        meta={guest ? STORY_GUEST_META : STORY_META}
        viewer={viewerKind}
        canEnd={!guest && connected === undefined}
        onLeave={leave}
        onEnd={leave}
        onRejoin={noop}
      />
    {/snippet}
  </JoinTransition>
</CallStoryFrame>
