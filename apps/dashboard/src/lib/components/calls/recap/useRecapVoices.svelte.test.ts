import type {
  RecapVoiceParticipantSource,
  RecapVoicesSection,
  VoiceClipLoader,
  VoiceClipResult,
} from "./types";
import { Duration } from "effect";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { useRecapVoices, VOICES_READY_CAP } from "./useRecapVoices.svelte";

interface SegmentRow {
  readonly participantId: string;
  readonly seq: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

interface FakeSegments {
  stale: boolean;
  details: unknown;
  complete: boolean;
  loading: boolean;
  error: unknown;
  current: SegmentRow[];
}

interface VoicesState {
  participants: RecapVoiceParticipantSource[];
  eligible: boolean;
  settled: boolean;
  loaded: boolean;
}

const NO_CLIP: VoiceClipResult = { kind: "none" };

const zero = vi.hoisted(() => ({
  segments: undefined as unknown,
  query: undefined as (() => unknown) | undefined,
}));

vi.mock("@reintersect/zero", () => ({
  queries: { callRecap: { voiceSegments: (args: unknown) => args } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => unknown) => {
    zero.query = query;

    return zero.segments;
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

const CAP_MS = Duration.toMillis(VOICES_READY_CAP);

const voice = (
  id: string,
  voiceIndex: number,
  voiceResolution: RecapVoiceParticipantSource["voiceResolution"],
  name: string | null = null,
): RecapVoiceParticipantSource => ({
  id,
  kind: "voice",
  deviceParticipantId: "participant-room",
  voiceIndex,
  voiceResolution,
  personId: name === null ? null : `person-${id}`,
  memberId: null,
  emailVerifiedAt: null,
  enrollsVoice: false,
  voiceLabeledAt: null,
  person: name === null ? null : { name },
});

const MEMBER: RecapVoiceParticipantSource = {
  id: "member-1",
  kind: "member",
  deviceParticipantId: null,
  voiceIndex: null,
  voiceResolution: null,
  personId: null,
  memberId: "member-1",
  emailVerifiedAt: null,
  enrollsVoice: false,
  voiceLabeledAt: null,
};

const sentence = (words: number) => `${Array.from({ length: words }, () => "pricing").join(" ")}.`;

const spoken = (participantId: string, seq: number): SegmentRow => ({
  participantId,
  seq,
  startMs: seq * 10_000,
  endMs: seq * 10_000 + 5000,
  text: sentence(12),
});

const fakeSegments = () => {
  const segments = $state<FakeSegments>({
    stale: false,
    details: { type: "unknown" },
    complete: false,
    loading: true,
    error: undefined,
    current: [],
  });

  zero.segments = segments;

  return segments;
};

const voicesState = (
  participants: RecapVoiceParticipantSource[],
  overrides: Partial<VoicesState> = {},
) => {
  const state = $state<VoicesState>({
    participants,
    eligible: true,
    settled: true,
    loaded: true,
    ...overrides,
  });

  return state;
};

const mountVoices = (
  state: VoicesState,
  loadClip: VoiceClipLoader = vi.fn(() => Promise.resolve(NO_CLIP)),
) => {
  const holder: { voices?: ReturnType<typeof useRecapVoices> } = {};
  const cleanup = $effect.root(() => {
    holder.voices = useRecapVoices(() => ({
      callId: "call-1",
      teamId: "team-1",
      teamSlug: "launch",
      transcriptVersion: 2,
      participants: state.participants,
      eligible: state.eligible,
      settled: state.settled,
      loaded: state.loaded,
      loadClip,
    }));
  });

  onTestFinished(cleanup);
  flushSync();

  if (!holder.voices) throw new Error("Missing recap voices");

  return holder.voices;
};

const quotedSeqs = (section: RecapVoicesSection | null, participantId: string) =>
  section?.quotes.kind === "ready"
    ? (section.quotes.byVoice.get(participantId) ?? []).map(({ seq }) => seq)
    : [];

const flushClips = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

const settle = async (segments: FakeSegments, current: SegmentRow[]) => {
  Object.assign(segments, {
    details: { type: "complete" },
    complete: true,
    loading: false,
    current,
  });
  flushSync();
  await flushClips();
};

const advance = (ms: number) => {
  vi.advanceTimersByTime(ms);
  flushSync();
};

describe("useRecapVoices", () => {
  it("never holds the recap when every voice has a name", () => {
    fakeSegments();

    const voices = mountVoices(
      voicesState([MEMBER, voice("voice-a", 0, "labeled", "Priya Raman")]),
    );

    expect(voices.ready).toBe(true);
    expect(voices.section).toBeNull();
    expect(zero.query?.()).toBeUndefined();
  });

  it("never holds the recap while the recap is still being written or for someone who wasn't there", () => {
    fakeSegments();

    const loadClip = vi.fn(() => Promise.resolve(NO_CLIP));
    const state = voicesState([voice("voice-a", 0, "pending")], { settled: false });
    const voices = mountVoices(state, loadClip);

    expect(voices.ready).toBe(true);
    expect(voices.section).toBeNull();
    expect(zero.query?.()).toBeUndefined();
    expect(loadClip).not.toHaveBeenCalled();

    state.settled = true;
    state.eligible = false;
    flushSync();

    expect(voices.ready).toBe(true);
    expect(zero.query?.()).toBeUndefined();
  });

  it("asks for quotes and clips once the recap is written", () => {
    fakeSegments();

    const loadClip = vi.fn(() => Promise.resolve(NO_CLIP));
    const state = voicesState([voice("voice-a", 0, "pending")], { settled: false });
    const voices = mountVoices(state, loadClip);

    state.settled = true;
    flushSync();

    expect(voices.ready).toBe(false);
    expect(zero.query?.()).toMatchObject({ participantIds: ["voice-a"] });
    expect(loadClip).toHaveBeenCalledWith("voice-a");
  });

  it("holds a voice until its clip lookup settles", async () => {
    const segments = fakeSegments();
    const clip = Promise.withResolvers<VoiceClipResult>();
    const voices = mountVoices(voicesState([voice("voice-a", 0, "pending")]), () => clip.promise);

    await settle(segments, [spoken("voice-a", 1)]);

    expect(voices.ready).toBe(false);
    expect(voices.section).toBeNull();

    clip.resolve({ kind: "audio", url: "https://api.test/voice/clips/clip-1" });
    await flushClips();

    expect(voices.ready).toBe(true);
    expect(voices.section?.clips.get("voice-a")).toEqual({
      kind: "audio",
      url: "https://api.test/voice/clips/clip-1",
    });
  });

  it("shows a voice whose clip lookup failed so the play button can try again", async () => {
    const segments = fakeSegments();
    const voices = mountVoices(voicesState([voice("voice-a", 0, "pending")]), () =>
      Promise.reject(new Error("offline")),
    );

    await settle(segments, [spoken("voice-a", 1)]);

    expect(voices.ready).toBe(true);
    expect(voices.section?.clips.get("voice-a")).toBeNull();
  });

  it("holds the recap until the quotes resolve, then paints the section with them", async () => {
    const segments = fakeSegments();
    const voices = mountVoices(
      voicesState([
        MEMBER,
        voice("voice-a", 0, "pending"),
        voice("voice-b", 1, "confirmed", "Sam"),
      ]),
    );

    expect(voices.ready).toBe(false);
    expect(voices.section).toBeNull();
    expect(zero.query?.()).toEqual({
      callId: "call-1",
      teamId: "team-1",
      transcriptVersion: 2,
      participantIds: ["voice-a"],
    });

    await settle(segments, [spoken("voice-a", 1)]);

    expect(voices.ready).toBe(true);
    expect(voices.section?.voices.map(({ participantId }) => participantId)).toEqual(["voice-a"]);
    expect(voices.section?.audience).toEqual({
      kind: "circle",
      teamId: "team-1",
      teamSlug: "launch",
    });
    expect(quotedSeqs(voices.section, "voice-a")).toContain(1);
  });

  it("paints with local rows before the server confirms them, then updates in place", async () => {
    const segments = fakeSegments();
    const voices = mountVoices(
      voicesState([voice("voice-a", 0, "pending"), voice("voice-b", 1, "unknown")]),
    );

    Object.assign(segments, { loading: false, current: [spoken("voice-a", 1)] });
    flushSync();
    await flushClips();

    const painted = voices.section;

    expect(voices.ready).toBe(true);
    expect(painted?.voices.map(({ participantId }) => participantId)).toEqual([
      "voice-a",
      "voice-b",
    ]);
    expect(quotedSeqs(painted, "voice-a")).toContain(1);
    expect(quotedSeqs(painted, "voice-b")).toEqual([]);

    await settle(segments, [spoken("voice-a", 1), spoken("voice-b", 2)]);

    expect(voices.ready).toBe(true);
    expect(quotedSeqs(voices.section, "voice-a")).toContain(1);
    expect(quotedSeqs(voices.section, "voice-b")).toContain(2);
  });

  it("paints the section with the quotes line when the quotes fail", async () => {
    const segments = fakeSegments();
    const voices = mountVoices(voicesState([voice("voice-a", 0, "pending")]));

    Object.assign(segments, {
      details: { type: "error" },
      loading: false,
      error: { type: "app", message: "failed" },
    });
    flushSync();
    await flushClips();

    expect(voices.ready).toBe(true);
    expect(voices.section?.quotes).toEqual({ kind: "error" });
  });

  it("stops holding the recap once the cap passes, then mounts the section when the quotes land", async () => {
    vi.useFakeTimers();

    const segments = fakeSegments();
    const voices = mountVoices(voicesState([voice("voice-a", 0, "pending")]));

    advance(CAP_MS - 1);

    expect(voices.ready).toBe(false);

    advance(1);

    expect(voices.ready).toBe(true);
    expect(voices.section).toBeNull();

    await settle(segments, [spoken("voice-a", 1)]);

    expect(voices.ready).toBe(true);
    expect(quotedSeqs(voices.section, "voice-a")).toContain(1);
  });

  it("measures the cap from when the rest of the recap is ready", () => {
    vi.useFakeTimers();
    fakeSegments();

    const state = voicesState([voice("voice-a", 0, "pending")], { loaded: false });
    const voices = mountVoices(state);

    advance(CAP_MS * 2);

    expect(voices.ready).toBe(false);

    state.loaded = true;
    flushSync();
    advance(CAP_MS - 1);

    expect(voices.ready).toBe(false);

    advance(1);

    expect(voices.ready).toBe(true);
  });

  it("keeps a voice named while you're here, with its quotes", async () => {
    const segments = fakeSegments();
    const state = voicesState([voice("voice-a", 0, "pending")]);
    const voices = mountVoices(state);

    await settle(segments, [spoken("voice-a", 1)]);

    state.participants = [voice("voice-a", 0, "labeled", "Priya Raman")];
    flushSync();

    expect(voices.ready).toBe(true);
    expect(
      voices.section?.voices.map(({ participantId, state: shown }) => [participantId, shown]),
    ).toEqual([["voice-a", "named"]]);
    expect(quotedSeqs(voices.section, "voice-a")).toContain(1);
    expect(zero.query?.()).toMatchObject({ participantIds: ["voice-a"] });
  });

  it("keeps the shown voices while a newly heard voice loads, then adds it with its quotes", async () => {
    const segments = fakeSegments();
    const state = voicesState([voice("voice-a", 0, "pending")]);
    const voices = mountVoices(state);

    await settle(segments, [spoken("voice-a", 1)]);

    state.participants = [voice("voice-a", 0, "pending"), voice("voice-b", 1, "unknown")];
    Object.assign(segments, {
      details: { type: "unknown" },
      complete: false,
      loading: true,
      current: [],
    });
    flushSync();
    await flushClips();

    expect(voices.section?.voices.map(({ participantId }) => participantId)).toEqual(["voice-a"]);
    expect(quotedSeqs(voices.section, "voice-a")).toContain(1);
    expect(zero.query?.()).toMatchObject({ participantIds: ["voice-a", "voice-b"] });

    await settle(segments, [spoken("voice-a", 1), spoken("voice-b", 2)]);

    expect(voices.section?.voices.map(({ participantId }) => participantId)).toEqual([
      "voice-a",
      "voice-b",
    ]);
    expect(quotedSeqs(voices.section, "voice-b")).toContain(2);
  });

  it("drops the section when the recap stops being one you can name voices on", async () => {
    const segments = fakeSegments();
    const state = voicesState([voice("voice-a", 0, "pending")]);
    const voices = mountVoices(state);

    await settle(segments, [spoken("voice-a", 1)]);

    expect(voices.section).not.toBeNull();

    state.eligible = false;
    flushSync();

    expect(voices.section).toBeNull();
  });
});
