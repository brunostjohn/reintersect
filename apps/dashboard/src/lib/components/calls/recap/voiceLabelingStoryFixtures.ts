// i18n-ignore-file: story fixture transcripts and names are sample user content.
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type {
  RecapVoice,
  RecapVoiceParticipantSource,
  RecapVoiceQuote,
  VoiceClipLoader,
} from "./types";
import { FILE_PREVIEW_FIXTURES } from "@reintersect/ui/file-preview/fixtures";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";

export const VOICE_STORY_CALL_ID = "call-room-story";

export const VOICE_STORY_TEAM = { teamId: "team-launch", teamSlug: "launch" } as const;

export const VOICE_UNNAMED: RecapVoice = {
  participantId: "voice-2",
  number: 2,
  personId: null,
  memberId: null,
  name: null,
  state: "unnamed",
  clipKey: null,
};

export const VOICE_PROBABLY: RecapVoice = {
  participantId: "voice-3",
  number: 3,
  personId: "person-sam",
  memberId: null,
  name: "Sam Lee",
  state: "probable",
  clipKey: "clip-sam",
};

export const VOICE_QUIET: RecapVoice = {
  participantId: "voice-5",
  number: 5,
  personId: null,
  memberId: null,
  name: null,
  state: "unnamed",
  clipKey: "clip-quiet",
};

export const VOICE_NAMED: RecapVoice = {
  ...VOICE_UNNAMED,
  personId: "person-priya",
  name: "Priya Raman",
  state: "named",
};

export const VOICE_PROBABLY_LONG: RecapVoice = {
  ...VOICE_PROBABLY,
  personId: "person-dana",
  name: "Dana Whitfield-Montgomery",
};

export const VOICE_NAMED_LONG: RecapVoice = {
  ...VOICE_NAMED,
  name: "Alexandra Konstantinidou-Fairweather",
};

export const VOICE_QUOTES = new Map<string, readonly RecapVoiceQuote[]>([
  [
    VOICE_UNNAMED.participantId,
    [
      {
        seq: 12,
        startMs: 84_000,
        text: "We can run the pilot in May if legal clears the data clause before the end of April.",
      },
      {
        seq: 31,
        startMs: 412_000,
        text: "I'd rather start with the two warehouses in Leeds than spread it across all five sites.",
      },
      {
        seq: 58,
        startMs: 1_120_000,
        text: "Send me the revised quote with the annual option and I'll take it to finance on Friday.",
      },
    ],
  ],
  [
    VOICE_PROBABLY.participantId,
    [
      {
        seq: 20,
        startMs: 236_000,
        text: "The integration work is the long pole, so let's get our engineers talking this week.",
      },
      {
        seq: 44,
        startMs: 790_000,
        text: "If the security review stays out of scope we can sign the order form this quarter.",
      },
    ],
  ],
]);

export const voiceParticipant = (
  voice: RecapVoice,
  resolution: RecapVoiceParticipantSource["voiceResolution"],
): RecapVoiceParticipantSource => ({
  id: voice.participantId,
  kind: "voice",
  deviceParticipantId: "participant-room-device",
  voiceIndex: voice.number - 1,
  voiceResolution: resolution,
  personId: voice.personId,
  memberId: voice.memberId,
  emailVerifiedAt: null,
  enrollsVoice: false,
  voiceLabeledAt: null,
  person: voice.name === null ? null : { name: voice.name },
});

export type VoiceClipStoryState = "plays" | "loading" | "fails" | "none";

export const storyClipLoader =
  (state: VoiceClipStoryState): VoiceClipLoader =>
  () => {
    if (state === "loading") return new Promise(() => undefined);
    if (state === "fails") return Promise.reject(new Error("clip unavailable"));
    if (state === "none") return Promise.resolve({ kind: "none" });

    return Promise.resolve({ kind: "audio", url: FILE_PREVIEW_FIXTURES.mp3.url });
  };

export type VoiceSegmentsStoryState = "ready" | "loading" | "error";

export const voiceSegmentsView = (state: VoiceSegmentsStoryState): StoryZeroView => {
  if (state === "loading") return { current: [], details: UNKNOWN };
  if (state === "error") return { current: [], details: ERRORED };

  return {
    current: [...VOICE_QUOTES].flatMap(([participantId, quotes]) =>
      quotes.map((quote) => ({ ...quote, participantId, endMs: quote.startMs + 6000 })),
    ),
    details: COMPLETE,
  };
};
