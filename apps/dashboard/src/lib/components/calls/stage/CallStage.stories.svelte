<script module lang="ts">
  import type { CallPanelTab } from "$lib/components/calls/types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { LONG_ECHO } from "$lib/components/calls/echo/echoFixtures";
  import { CAPTION_TRANSCRIPT } from "$lib/components/calls/stories/captionFixtures";
  import {
    FakeCallRoom,
    type FakeCallRoomInit,
  } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import {
    EXTERNAL_PARTICIPANT,
    GUEST_PARTICIPANT,
    makeParticipant,
    makeParticipants,
    STORY_CHAT,
    STORY_HEADLINE,
    STORY_RETURNED_CATCH_UP,
    storyAwayUntil,
  } from "$lib/components/calls/stories/fixtures";
  import {
    STORY_ECHOES,
    STORY_LINES,
    STORY_LIVE_ITEM_LIST,
    STORY_LONG_REQUEST,
    STORY_LONG_REQUEST_RUNNING,
  } from "$lib/components/calls/stories/liveFixtures";
  import { storyTrack, withCameras } from "$lib/components/calls/stories/storyTrack";
  import CallStage from "./CallStage.svelte";
  import CallStagePlayground from "./CallStagePlayground.svelte";

  const FOUR = withCameras([...makeParticipants(3), GUEST_PARTICIPANT]).map((participant, index) =>
    index === 1 ? { ...participant, isSpeaking: true } : participant,
  );

  const room = (init: FakeCallRoomInit = {}) =>
    new FakeCallRoom({ participants: FOUR, chat: STORY_CHAT, ...init });

  const lastMember = (guests = false) =>
    room({
      participants: withCameras([...makeParticipants(1), ...(guests ? [GUEST_PARTICIPANT] : [])]),
    });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const withConnected = () =>
    room({
      participants: withCameras([
        ...makeParticipants(2),
        { ...EXTERNAL_PARTICIPANT, isSpeaking: true },
        GUEST_PARTICIPANT,
      ]),
    });

  const CONNECTED_SELF = {
    ...EXTERNAL_PARTICIPANT,
    identity: "external:actor-self",
    name: "Dana Okafor",
    isLocal: true,
  };

  const fromConnected = (others = true) =>
    room({
      participants: withCameras([
        CONNECTED_SELF,
        ...(others
          ? [
              makeParticipant({ identity: "member:story-1", name: "Grace Hopper · Northwind" }),
              makeParticipant({ identity: "member:story-2", name: "Alan Turing · Northwind" }),
            ]
          : []),
        GUEST_PARTICIPANT,
      ]),
    });

  const listening = (init: FakeCallRoomInit = {}) =>
    room({ transcript: STORY_LINES.five, listener: "listening", ...init });

  const running = () => listening({ doIts: [STORY_LONG_REQUEST_RUNNING] });

  const crowded = () => listening({ participants: withCameras(makeParticipants(14)) });

  const SHARED_SCREEN = storyTrack({ hue: 250, width: 1440, height: 900 });

  const presenting = () => {
    const participants = FOUR.map((participant, index) =>
      index === 2 ? { ...participant, screenTrack: SHARED_SCREEN } : participant,
    );

    return room({
      participants,
      screenShare: { identity: participants[2]?.identity ?? "", track: SHARED_SCREEN },
    });
  };

  const awayRoom = () =>
    listening({
      items: STORY_LIVE_ITEM_LIST,
      headline: STORY_HEADLINE,
      local: { micEnabled: false, camEnabled: false },
      away: { untilMs: storyAwayUntil(), sinceMs: Date.now() - 8 * 60_000 },
      timelineOriginMs: Date.now() - 30 * 60_000,
    });

  const othersAway = FOUR.map((participant, index) =>
    index === 2
      ? { ...participant, awayUntilMs: storyAwayUntil(), micEnabled: false }
      : participant,
  );

  const stepOutHotkey = () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "o", code: "KeyO", metaKey: true, shiftKey: true }),
    );
  };

  const holdRewind = () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
  };

  const openRecord = () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "q" }));
  };

  const hearing = (init: FakeCallRoomInit = {}) =>
    listening({ transcript: CAPTION_TRANSCRIPT, ...init });

  const offTheRecord = (byName: string | null, init: FakeCallRoomInit = {}) =>
    listening({ offRecord: { since: Date.now() - 4 * 60_000, byName }, ...init });

  const pressCaptionsKey = () => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
  };

  const body = () => within(document.body);

  const press = async (name: string) => {
    await userEvent.click(await body().findByRole("button", { name }));
  };

  const hover = async (name: string) => {
    await userEvent.hover(await body().findByRole("button", { name }));
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call stage",
    component: CallStage,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet stage(fake: FakeCallRoom, panelTab: CallPanelTab | null = null, canEnd = true)}
  <CallStagePlayground
    room={fake}
    initialOpen={panelTab !== null}
    panelTab={panelTab ?? "chat"}
    {canEnd}
  />
{/snippet}

<Story asChild name="Connected">{@render stage(room())}</Story>

<Story asChild name="Reconnecting">{@render stage(room({ phase: "reconnecting" }))}</Story>

<Story asChild name="Audio blocked">{@render stage(room({ canPlaybackAudio: false }))}</Story>

<Story asChild name="Disconnected">
  {@render stage(room({ phase: "disconnected", disconnectReason: "connection_lost" }))}
</Story>

<Story asChild name="Removed">
  {@render stage(room({ phase: "disconnected", disconnectReason: "removed" }))}
</Story>

<Story asChild name="Cap warning">
  {@render stage(room({ systemNotice: { kind: "capWarning", minutes: 10 } }))}
</Story>

<Story asChild name="Screen share">{@render stage(presenting())}</Story>

<Story asChild name="Phone screen share" globals={PHONE}>{@render stage(presenting())}</Story>

<Story asChild name="Chat panel">{@render stage(room(), "chat")}</Story>

<Story asChild name="People panel">{@render stage(room(), "people")}</Story>

<Story asChild name="Panel toggle"><CallStagePlayground room={room()} toggle /></Story>

<Story asChild name="Panel at the floor">
  <CallStagePlayground room={room()} toggle initialOpen class="max-w-[1000px]" />
</Story>

<Story asChild name="Empty call">
  {@render stage(room({ participants: makeParticipants(1), chat: [] }), "chat", false)}
</Story>

<Story asChild name="Phone" globals={{ viewport: { value: "mobile1", isRotated: false } }}>
  {@render stage(room())}
</Story>

<Story asChild name="Phone drawer" globals={{ viewport: { value: "mobile1", isRotated: false } }}>
  {@render stage(room(), "chat")}
</Story>

<Story asChild name="Host leave options" play={() => press("Leave options")}>
  {@render stage(room())}
</Story>

<Story asChild name="Last member alone">
  <CallStagePlayground room={lastMember()} canEnd={false} />
</Story>

<Story asChild name="Last member alone ending" play={() => press("End the call")}>
  <CallStagePlayground room={lastMember()} canEnd={false} endOutcome="pending" />
</Story>

<Story asChild name="Last member leave option" play={() => press("Leave options")}>
  <CallStagePlayground room={lastMember()} canEnd={false} />
</Story>

<Story asChild name="Last member with guests">
  <CallStagePlayground room={lastMember(true)} canEnd={false} />
</Story>

<Story
  asChild
  name="Last member with guests confirm"
  play={() => press("End the call for everyone")}
>
  <CallStagePlayground room={lastMember(true)} canEnd={false} />
</Story>

<Story
  asChild
  name="Last member with guests ending"
  play={async () => {
    await press("End the call for everyone");
    await press("End for everyone");
  }}
>
  <CallStagePlayground room={lastMember(true)} canEnd={false} endOutcome="pending" />
</Story>

<Story asChild name="Phone last member" globals={PHONE}>
  <CallStagePlayground room={lastMember(true)} canEnd={false} />
</Story>

<Story asChild name="Phone last member more" globals={PHONE} play={() => press("More")}>
  <CallStagePlayground room={lastMember(true)} canEnd={false} />
</Story>

<Story asChild name="Phone host options" globals={PHONE} play={() => press("Leave the call")}>
  {@render stage(room())}
</Story>

<Story asChild name="Rewind held" play={holdRewind}>
  <CallStagePlayground room={listening()} liveEnabled={true} />
</Story>

<Story asChild name="Rewind before anyone spoke" play={holdRewind}>
  <CallStagePlayground room={listening({ transcript: [] })} liveEnabled={true} />
</Story>

<Story asChild name="Guest rewind" play={holdRewind}>
  <CallStagePlayground room={listening()} viewer="guest" canEnd={false} liveEnabled={true} />
</Story>

<Story asChild name="Phone rewind" globals={PHONE} play={holdRewind}>
  <CallStagePlayground room={listening({ transcript: STORY_LINES.twenty })} liveEnabled={true} />
</Story>

<Story asChild name="Phone guest rewind" globals={PHONE} play={holdRewind}>
  <CallStagePlayground room={listening()} viewer="guest" canEnd={false} liveEnabled={true} />
</Story>

<Story asChild name="Echo">
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.decision} />
</Story>

<Story asChild name="Echo, long text">
  <CallStagePlayground room={listening()} liveEnabled={true} echo={LONG_ECHO} />
</Story>

<Story asChild name="Echo, missing">
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.missing} />
</Story>

<Story asChild name="Echo, Do it running">
  <CallStagePlayground room={running()} liveEnabled={true} echo={STORY_LONG_REQUEST} />
</Story>

<Story asChild name="Echo with rewind" play={holdRewind}>
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.decision} />
</Story>

<Story asChild name="Echo with the record card" play={openRecord}>
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.missing} />
</Story>

<Story asChild name="Echo above the pager">
  <CallStagePlayground room={crowded()} liveEnabled={true} echo={STORY_ECHOES.decision} />
</Story>

<Story asChild name="Phone echo" globals={PHONE}>
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.decision} />
</Story>

<Story asChild name="Phone echo, long text" globals={PHONE}>
  <CallStagePlayground room={listening()} liveEnabled={true} echo={LONG_ECHO} />
</Story>

<Story asChild name="Phone echo, missing" globals={PHONE}>
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.missing} />
</Story>

<Story asChild name="Phone echo, Do it running" globals={PHONE}>
  <CallStagePlayground room={running()} liveEnabled={true} echo={STORY_LONG_REQUEST} />
</Story>

<Story asChild name="Phone echo with rewind" globals={PHONE} play={holdRewind}>
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.request} />
</Story>

<Story asChild name="Phone echo with the record card" globals={PHONE} play={openRecord}>
  <CallStagePlayground room={listening()} liveEnabled={true} echo={STORY_ECHOES.decision} />
</Story>

<Story asChild name="Stepped out">
  <CallStagePlayground room={awayRoom()} liveEnabled={true} />
</Story>

<Story asChild name="Phone stepped out" globals={PHONE}>
  <CallStagePlayground room={awayRoom()} liveEnabled={true} />
</Story>

<Story asChild name="Someone else stepped out">
  <CallStagePlayground room={listening({ participants: othersAway })} liveEnabled={true} />
</Story>

<Story asChild name="Back with a catch-up">
  <CallStagePlayground
    room={listening({ returnedCatchUp: STORY_RETURNED_CATCH_UP })}
    liveEnabled={true}
  />
</Story>

<Story asChild name="Step out shortcut" play={stepOutHotkey}>
  <CallStagePlayground room={listening()} liveEnabled={true} />
</Story>

<Story asChild name="Step out from the leave menu" play={() => press("Leave options")}>
  <CallStagePlayground room={listening()} liveEnabled={true} />
</Story>

<Story asChild name="Captions on">
  <CallStagePlayground room={hearing()} liveEnabled={true} captions keepHearing />
</Story>

<Story asChild name="Captions off">
  <CallStagePlayground room={hearing()} liveEnabled={true} />
</Story>

<Story asChild name="Captions from the C key" play={pressCaptionsKey}>
  <CallStagePlayground room={hearing()} liveEnabled={true} keepHearing />
</Story>

<Story asChild name="Captions under an echo">
  <CallStagePlayground
    room={hearing()}
    liveEnabled={true}
    captions
    keepHearing
    echo={STORY_ECHOES.decision}
  />
</Story>

<Story asChild name="Captions give way to rewind" play={holdRewind}>
  <CallStagePlayground room={hearing()} liveEnabled={true} captions />
</Story>

<Story asChild name="Captions above the pager">
  <CallStagePlayground
    room={hearing({ participants: withCameras(makeParticipants(14)) })}
    liveEnabled={true}
    captions
    keepHearing
  />
</Story>

<Story asChild name="Captions unavailable" play={() => hover("Captions")}>
  <CallStagePlayground room={hearing({ listener: "down" })} liveEnabled={true} captions />
</Story>

<Story asChild name="Guest captions">
  <CallStagePlayground
    room={hearing()}
    viewer="guest"
    canEnd={false}
    liveEnabled={true}
    captions
    keepHearing
  />
</Story>

<Story asChild name="Phone captions" globals={PHONE}>
  <CallStagePlayground room={hearing()} liveEnabled={true} captions keepHearing />
</Story>

<Story asChild name="Phone more with captions" globals={PHONE} play={() => press("More")}>
  <CallStagePlayground room={hearing()} liveEnabled={true} canEnd={false} />
</Story>

<Story asChild name="Off the record, organiser">
  <CallStagePlayground room={offTheRecord("Ada Lovelace")} liveEnabled={true} captions />
</Story>

<Story asChild name="Off the record, member">
  <CallStagePlayground
    room={offTheRecord("Grace Hopper")}
    liveEnabled={true}
    canEnd={false}
    captions
  />
</Story>

<Story asChild name="Off the record, guest">
  <CallStagePlayground
    room={offTheRecord("Grace Hopper")}
    viewer="guest"
    canEnd={false}
    liveEnabled={true}
    captions
  />
</Story>

<Story asChild name="Off the record, joined late">
  <CallStagePlayground room={offTheRecord(null)} liveEnabled={true} canEnd={false} />
</Story>

<Story asChild name="Off the record, captions hint" play={() => hover("Captions")}>
  <CallStagePlayground room={offTheRecord("Grace Hopper")} liveEnabled={true} captions />
</Story>

<Story asChild name="Off the record, resuming" play={() => press("Resume")}>
  <CallStagePlayground room={offTheRecord("Grace Hopper")} liveEnabled={true} />
</Story>

<Story asChild name="Go off the record menu" play={() => press("More")}>
  <CallStagePlayground room={hearing()} liveEnabled={true} />
</Story>

<Story asChild name="Back on the record menu" play={() => press("More")}>
  <CallStagePlayground room={offTheRecord("Ada Lovelace")} liveEnabled={true} />
</Story>

<Story asChild name="Phone off the record, organiser" globals={PHONE}>
  <CallStagePlayground room={offTheRecord("Ada Lovelace")} liveEnabled={true} />
</Story>

<Story asChild name="Phone off the record, guest" globals={PHONE}>
  <CallStagePlayground
    room={offTheRecord("Grace Hopper")}
    viewer="guest"
    canEnd={false}
    liveEnabled={true}
  />
</Story>

<Story asChild name="Phone go off the record" globals={PHONE} play={() => press("More")}>
  <CallStagePlayground room={hearing()} liveEnabled={true} />
</Story>

<Story asChild name="Someone from a connected workspace in the room">
  <CallStagePlayground room={withConnected()} initialOpen panelTab="people" />
</Story>

<Story asChild name="Joined from the connected workspace">
  <CallStagePlayground
    room={fromConnected()}
    viewer="external"
    canEnd={false}
    initialOpen
    panelTab="people"
  />
</Story>

<Story asChild name="Last one in from the connected workspace, with a guest">
  <CallStagePlayground room={fromConnected(false)} viewer="external" canEnd={false} />
</Story>

<Story asChild name="Joined from the connected workspace, phone" globals={PHONE}>
  <CallStagePlayground room={fromConnected()} viewer="external" canEnd={false} />
</Story>
