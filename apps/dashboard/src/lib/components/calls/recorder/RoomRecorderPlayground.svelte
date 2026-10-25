<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { CallContext } from "$lib/components/calls/panel/context/types";
  import type {
    CallLiveItem,
    CallProfile,
    CallVoice,
    DoItStart,
  } from "$lib/components/calls/types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Option, Schema } from "effect";
  import { onMount, untrack } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { STORY_CONTEXT } from "$lib/components/calls/panel/context/contextFixtures";
  import { captionsPreference } from "$lib/components/calls/stage/live";
  import { FakeCallRoom } from "$lib/components/calls/stories/fakeCallRoom.svelte";
  import {
    ROOM_DEVICE_IDENTITY,
    ROOM_ECHOES,
    ROOM_HEADLINE,
    ROOM_ITEMS,
    ROOM_NOTE_ITEM,
    ROOM_SELF,
    ROOM_TOPICS,
    ROOM_TRANSCRIPT,
    ROOM_VOICES,
    ROOM_VOICES_WITH_SUGGESTION,
    VOICE_BRUNO,
    VOICE_FABIA,
    VOICE_UNKNOWN,
  } from "$lib/components/calls/stories/roomFixtures";
  import { provideConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import RoomRecorder from "./RoomRecorder.svelte";

  type RecorderStoryMode =
    | "starting"
    | "startingThenListening"
    | "notListening"
    | "pausedBeforeWords"
    | "paused"
    | "listening"
    | "live"
    | "captions"
    | "unknownVoices"
    | "suggestions"
    | "voicesUnavailable"
    | "micBlocked"
    | "offRecord"
    | "contextLoading"
    | "probable"
    | "probableConfirmed"
    | "ended";

  interface Props {
    mode: RecorderStoryMode;
    width?: number;
    title?: string;
    readOnly?: boolean;
  }

  const { mode, width = 1280, title = "Acme pilot pricing", readOnly = false }: Props = $props();

  const NEXT_TOPIC_MS = 2400;
  const LISTENER_ARRIVES_MS = 2000;
  const LISTENER_DROPS_MS = 800;
  const BEFORE_WORDS = new Set<RecorderStoryMode>([
    "listening",
    "micBlocked",
    "starting",
    "startingThenListening",
    "notListening",
    "pausedBeforeWords",
  ]);
  const UNHEARD = new Set<RecorderStoryMode>(["starting", "startingThenListening", "notListening"]);
  const NOT_LISTENING_FOR_MS = 15_000;
  const MULTI = [{ deviceIdentity: ROOM_DEVICE_IDENTITY, mode: "multi" as const }];
  const STORY_TEAM_ID = "team-room-story";
  const STORY_POST_ID = "post-room-story";
  const RenameArgs = Schema.Struct({ title: Schema.String });
  const PROFILES = new Map<string, CallProfile>([
    ["self", { name: "Bruno St John", image: null, imageTransformedAt: null }],
  ]);

  const PROBABLE_FABIA: CallVoice = { ...VOICE_FABIA, resolution: "auto", confidence: 0.68 };
  const PROBABLE_ACTION: CallLiveItem = {
    id: "room-probable-action",
    kind: "action",
    status: "open",
    text: "Send legal the order form before Thursday",
    quote: "Send legal the order form before Thursday",
    seq: 2,
    atMs: 724_000,
    speakerIdentity: PROBABLE_FABIA.voiceIdentity,
    speakerName: "Fabia Kerr",
    ownerParticipantId: null,
    ownerIdentity: PROBABLE_FABIA.voiceIdentity,
    ownerName: "Fabia Kerr",
    ownerMemberId: null,
    addresseeMemberId: null,
    addresseeName: null,
    reachesAt: null,
    createdAt: Date.now() - 50_000,
  };

  const isProbable = (storyMode: RecorderStoryMode) =>
    storyMode === "probable" || storyMode === "probableConfirmed";

  const voicesFor = (storyMode: RecorderStoryMode) => {
    if (isProbable(storyMode))
      return [{ ...VOICE_BRUNO, resolution: "confirmed" as const }, PROBABLE_FABIA];
    if (storyMode === "suggestions") return ROOM_VOICES_WITH_SUGGESTION;
    if (storyMode === "unknownVoices")
      return [VOICE_UNKNOWN, { ...VOICE_UNKNOWN, index: 4, voiceIdentity: "voice:device-self:4" }];

    return ROOM_VOICES;
  };

  const transcriptFor = (storyMode: RecorderStoryMode) =>
    storyMode === "voicesUnavailable"
      ? ROOM_TRANSCRIPT.map((line) => ({
          ...line,
          participantIdentity: ROOM_DEVICE_IDENTITY,
          name: "Bruno St John",
        }))
      : ROOM_TRANSCRIPT;

  const itemsFor = (storyMode: RecorderStoryMode) =>
    isProbable(storyMode) ? [...ROOM_ITEMS, PROBABLE_ACTION] : ROOM_ITEMS;

  const joinedAtFor = (storyMode: RecorderStoryMode) => {
    if (storyMode === "notListening") return Date.now() - NOT_LISTENING_FOR_MS;
    if (UNHEARD.has(storyMode)) return Date.now();

    return undefined;
  };

  const trackModesFor = (storyMode: RecorderStoryMode) => {
    if (UNHEARD.has(storyMode)) return null;
    if (storyMode === "voicesUnavailable") return [];

    return MULTI;
  };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const initialMode = untrack(() => mode);
  const started = !BEFORE_WORDS.has(initialMode);
  const unheard = UNHEARD.has(initialMode);
  const room = new FakeCallRoom({
    phase: initialMode === "ended" ? "ended" : "connected",
    disconnectReason: initialMode === "ended" ? "ended" : null,
    participants: [ROOM_SELF],
    local: {
      identity: ROOM_DEVICE_IDENTITY,
      camEnabled: false,
      isSpeaking: started,
      micEnabled: initialMode !== "micBlocked",
    },
    joinedAtMs: joinedAtFor(initialMode),
    listener: unheard ? "down" : "listening",
    roomDevice: true,
    trackModes: trackModesFor(initialMode),
    voices: started && initialMode !== "voicesUnavailable" ? voicesFor(initialMode) : [],
    transcript: started ? transcriptFor(initialMode) : [],
    headline: started ? ROOM_HEADLINE : null,
    topics: started ? ROOM_TOPICS : null,
    items: started ? itemsFor(initialMode) : [],
    echoes: started ? ROOM_ECHOES : [],
    offRecord: initialMode === "offRecord" ? { since: Date.now() - 40_000, byName: null } : null,
  });

  if (initialMode === "micBlocked")
    room.deviceError = { kind: "audioinput", name: "NotAllowedError" };

  const contextSource = (): Promise<CallContext> =>
    mode === "contextLoading"
      ? new Promise<CallContext>(() => undefined)
      : Promise.resolve(STORY_CONTEXT);

  const doItItem = (): Promise<DoItStart> => Promise.resolve("started");

  let meetingTitle = $state(untrack(() => title));

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === mutators.circleChat.renameConversation.mutatorName) {
      Option.map(Schema.decodeUnknownOption(RenameArgs)(args), (renamed) => {
        meetingTitle = renamed.title;
      });
    }

    return Promise.resolve();
  };

  onMount(() => {
    const before = captionsPreference.on;

    captionsPreference.on = mode === "captions" || isProbable(mode);

    const nextTopic = () => {
      room.setHeadline({ text: "on the onboarding emails", atMs: 900_000 });
      room.setTopics({ revision: 4, topics: ["Onboarding emails"] });
      room.pushItem(ROOM_NOTE_ITEM);
    };
    const confirmFabia = () => room.pushVoice({ ...PROBABLE_FABIA, resolution: "confirmed" });
    const later = mode === "probableConfirmed" ? confirmFabia : nextTopic;
    const timer =
      mode === "live" || mode === "probableConfirmed"
        ? setTimeout(later, NEXT_TOPIC_MS)
        : undefined;
    const listenerArrives = () => {
      room.setListener("listening");
      room.trackModes = MULTI;
    };
    const arrival =
      mode === "startingThenListening"
        ? setTimeout(listenerArrives, LISTENER_ARRIVES_MS)
        : undefined;
    const drop =
      mode === "paused" || mode === "pausedBeforeWords"
        ? setTimeout(() => room.setListener("paused"), LISTENER_DROPS_MS)
        : undefined;

    return () => {
      clearTimeout(timer);
      clearTimeout(arrival);
      clearTimeout(drop);
      captionsPreference.on = before;
    };
  });

  setIsPhoneContext();
  setQueryClientContext(queryClient);
  setStoryZero(() => ({ current: undefined, details: COMPLETE }), mutate);
  provideConversationCorrections(() => STORY_TEAM_ID);
  provideCircleWritable(() => !readOnly);
</script>

<Tooltip.Provider>
  <div style:width="{width}px" class="h-[720px] max-w-full border border-border/70 bg-background">
    <RoomRecorder
      {room}
      callId="call-room-story"
      postId={STORY_POST_ID}
      title={meetingTitle}
      profiles={PROFILES}
      viewerMemberId="self"
      canEnd
      contextEnabled
      liveEnabled
      {contextSource}
      onEnd={() => undefined}
      onLeave={() => undefined}
      onRejoin={() => undefined}
      doItItem={readOnly ? undefined : doItItem}
    />
  </div>
  <Toaster />
</Tooltip.Provider>
