import type {
  RecapVoice,
  RecapVoiceParticipantSource,
  RecapVoiceQuotes,
  RecapVoicesSection,
  VoiceClipLoader,
  VoiceClipResult,
} from "./types";
import { useTimeout } from "@reintersect/ui";
import { queries } from "@reintersect/zero";
import { Array, Duration, Option } from "effect";
import { watch } from "runed";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { useZeroQuery } from "$lib/components/zero";
import { recapVoices, voiceQuotes, voicesToName } from "./recapVoices";

export const VOICES_READY_CAP = Duration.millis(1200);

interface RecapVoicesInputs {
  readonly callId: string;
  readonly teamId: string | null;
  readonly teamSlug: string;
  readonly transcriptVersion: number;
  readonly participants: readonly RecapVoiceParticipantSource[];
  readonly eligible: boolean;
  readonly settled: boolean;
  readonly loaded: boolean;
  readonly loadClip: VoiceClipLoader;
}

interface ResolvedQuotes {
  readonly quotes: RecapVoiceQuotes;
  readonly covered: ReadonlySet<string>;
}

export const useRecapVoices = (inputs: () => RecapVoicesInputs) => {
  const asked = new SvelteSet<string>();
  const clips = new SvelteMap<string, VoiceClipResult | null>();
  const requestedClips = new Set<string>();

  let held = $state.raw<ResolvedQuotes | null>(null);
  let capped = $state(false);

  const cap = useTimeout(() => ({
    time: VOICES_READY_CAP,
    execute: () => {
      capped = true;
    },
  }));

  const teamId = $derived(inputs().eligible ? inputs().teamId : null);
  const wanted = $derived(
    teamId !== null && inputs().settled && voicesToName(inputs().participants) > 0,
  );
  const asking = $derived(teamId !== null && (wanted || asked.size > 0));
  const voices = $derived(recapVoices(inputs().participants));
  const needing = $derived(
    Array.map(
      Array.filter(voices, ({ state }) => state !== "named"),
      ({ participantId }) => participantId,
    ),
  );
  const shown = $derived(
    asking
      ? Array.filter(
          voices,
          ({ participantId, state }) => state !== "named" || asked.has(participantId),
        )
      : [],
  );
  const participantIds = $derived(Array.map(shown, ({ participantId }) => participantId));
  const clipKeys = $derived(Array.filterMap(shown, ({ clipKey }) => Option.fromNullable(clipKey)));

  const segments = useZeroQuery(() => {
    const { callId, transcriptVersion } = inputs();

    return teamId === null || participantIds.length === 0
      ? undefined
      : queries.callRecap.voiceSegments({ callId, teamId, transcriptVersion, participantIds });
  });
  const fresh = $derived.by((): ResolvedQuotes | null => {
    if (segments.stale || segments.details === undefined) return null;
    if (segments.error !== undefined) {
      return { quotes: { kind: "error" }, covered: new Set(participantIds) };
    }
    if (segments.loading) return null;

    return {
      quotes: { kind: "ready", byVoice: voiceQuotes(segments.current ?? []) },
      covered: new Set(participantIds),
    };
  });
  const resolved = $derived(fresh ?? held);

  const voiceReady = ({ participantId, clipKey }: RecapVoice) =>
    resolved?.covered.has(participantId) === true && (clipKey === null || clips.has(clipKey));

  const ready = $derived(Array.filter(shown, voiceReady));
  const section = $derived<RecapVoicesSection | null>(
    teamId !== null && resolved !== null && ready.length > 0
      ? {
          voices: ready,
          quotes: resolved.quotes,
          clips,
          audience: { kind: "circle", teamId, teamSlug: inputs().teamSlug },
        }
      : null,
  );
  const holding = $derived(wanted && ready.length < shown.length);
  const settled = $derived(!holding || capped);

  watch(
    () => (asking ? needing : []),
    (ids) => Array.forEach(ids, (id) => asked.add(id)),
  );

  watch(
    () => fresh,
    (next) => {
      if (next !== null) held = next;
    },
  );

  watch(
    () => (wanted ? clipKeys : []),
    (keys) => {
      const load = inputs().loadClip;

      Array.forEach(keys, (key) => {
        if (requestedClips.has(key)) return;

        requestedClips.add(key);
        void load(key).then(
          (clip) => clips.set(key, clip),
          () => clips.set(key, null),
        );
      });
    },
  );

  watch(
    () => inputs().loaded && holding,
    (waiting) => {
      if (waiting) cap.start();
      else cap.stop();
    },
  );

  return {
    get ready() {
      return settled;
    },
    get section() {
      return section;
    },
  };
};
