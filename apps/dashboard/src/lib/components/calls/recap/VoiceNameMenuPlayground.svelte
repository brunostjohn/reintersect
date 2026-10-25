<script lang="ts">
  // i18n-ignore-file: story transcript lines and names are sample user content.
  import type { RecapPerson, RecapTranscriptSegment } from "@reintersect/recap-svelte";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { WhosThisAction } from "$lib/components/persons/types";
  import type { RecapSpeakerName, RecapVoice } from "./types";
  import { RecapTranscriptRow } from "@reintersect/recap-svelte";
  import { COMPLETE } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { candidateView } from "$lib/components/circleChat/tray/voiceMemoStoryFixtures";
  import WhosThisPicker from "$lib/components/persons/WhosThisPicker.svelte";
  import VoiceNameMenu from "./VoiceNameMenu.svelte";
  import {
    VOICE_NAMED,
    VOICE_PROBABLY,
    VOICE_STORY_CALL_ID,
    VOICE_STORY_TEAM,
    VOICE_UNNAMED,
  } from "./voiceLabelingStoryFixtures";

  interface Naming {
    readonly action: WhosThisAction;
    readonly anchor: HTMLElement;
  }

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();

  const person = (id: string, name: string, memberId: string | null = null): RecapPerson => ({
    id,
    name,
    kind: memberId === null ? "guest" : "member",
    memberId,
    image: null,
    imageSrcset: undefined,
    joined: true,
    handle: null,
  });

  const NAMED: RecapVoice = { ...VOICE_NAMED, participantId: "voice-4", number: 4 };

  const GUEST_UNNAMED_ID = "guest-jordan";

  const GUEST_NAMED_ID = "guest-fabia";

  const voiceName = (voice: RecapVoice): readonly [string, RecapSpeakerName] => [
    voice.participantId,
    {
      target: {
        kind: "callParticipant",
        callId: VOICE_STORY_CALL_ID,
        participantId: voice.participantId,
      },
      number: voice.number,
      personId: voice.personId,
      name: voice.name,
      state: voice.state,
    },
  ];

  const PEOPLE = new Map<string, RecapPerson>([
    ["member-bruno", person("member-bruno", "Bruno St John", "member-story")],
    [VOICE_UNNAMED.participantId, person(VOICE_UNNAMED.participantId, "Voice 2")],
    [NAMED.participantId, person(NAMED.participantId, "Priya Raman")],
    [VOICE_PROBABLY.participantId, person(VOICE_PROBABLY.participantId, "Sam Lee")],
    [GUEST_UNNAMED_ID, person(GUEST_UNNAMED_ID, "Jordan")],
    [GUEST_NAMED_ID, person(GUEST_NAMED_ID, "Fabia Rossi")],
  ]);

  const VOICES = new Map<string, RecapSpeakerName>([
    voiceName(VOICE_UNNAMED),
    voiceName(NAMED),
    voiceName(VOICE_PROBABLY),
    [
      GUEST_UNNAMED_ID,
      {
        target: { kind: "callGuest", callId: VOICE_STORY_CALL_ID, participantId: GUEST_UNNAMED_ID },
        number: null,
        personId: null,
        name: null,
        state: "unnamed",
      },
    ],
    [
      GUEST_NAMED_ID,
      {
        target: { kind: "callGuest", callId: VOICE_STORY_CALL_ID, participantId: GUEST_NAMED_ID },
        number: null,
        personId: "person-fabia",
        name: "Fabia Rossi",
        state: "named",
      },
    ],
  ]);

  const segment = (seq: number, participantId: string, text: string): RecapTranscriptSegment => ({
    id: `segment-${seq}`,
    seq,
    participantId,
    startMs: seq * 9000,
    endMs: seq * 9000 + 8000,
    text,
  });

  const SEGMENTS = [
    segment(1, "member-bruno", "Thanks for coming in. Let's start with the pilot timeline."),
    segment(
      2,
      VOICE_UNNAMED.participantId,
      "We can run it in May if legal clears the data clause.",
    ),
    segment(3, NAMED.participantId, "Finance needs the revised quote before Friday."),
    segment(4, VOICE_PROBABLY.participantId, "The integration work is the long pole for us."),
    segment(5, GUEST_UNNAMED_ID, "I joined from the link, so I'm not sure I'm on your list."),
    segment(6, GUEST_NAMED_ID, "I'll take the security questionnaire back to our team."),
  ];

  const viewFor = (queryName: string | undefined) =>
    candidateView(queryName) ?? { current: undefined, details: COMPLETE };

  let naming = $state.raw<Naming | null>(null);
</script>

<ChatStoryProvider {viewFor} {theme} width="main">
  <div class="mx-auto flex w-full max-w-xl flex-col py-6">
    {#each SEGMENTS as line, index (line.id)}
      {@const voice = VOICES.get(line.participantId)}
      {#snippet voiceSpeaker(name: string)}
        {#if voice}
          <VoiceNameMenu
            {name}
            {voice}
            onaction={(action, anchor) => (naming = { action, anchor })}
          />
        {/if}
      {/snippet}
      <RecapTranscriptRow
        segment={line}
        previous={SEGMENTS[index - 1]}
        person={PEOPLE.get(line.participantId)}
        speaker={voice ? voiceSpeaker : undefined}
      />
    {/each}
  </div>

  {#if naming}
    <WhosThisPicker
      open
      anchor={naming.anchor}
      audience={{ kind: "circle", ...VOICE_STORY_TEAM }}
      action={naming.action}
      onclose={() => (naming = null)}
    />
  {/if}
</ChatStoryProvider>
