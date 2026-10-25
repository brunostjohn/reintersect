import type { LocalAudioTrack, Room, RoomEventCallbacks } from "livekit-client";
import type { PreconnectApi, PreconnectCapture, PreconnectRecording } from "./types";
import {
  CALL_PRECONNECT_MAX_MS,
  CALL_PRECONNECT_RTT_MAX_MS,
  CALL_PRECONNECT_SAMPLE_RATE,
} from "@reintersect/effect/schema/callLive";
import { Duration } from "effect";
import { parseCallIdentity } from "./participantView";

export const PRECONNECT_MAX = Duration.seconds(20);

const MIME_TYPES = ["audio/webm;codecs=opus", "audio/mp4"] as const;

const INT16_MAX = 32_767;

const NO_RECORDING: PreconnectRecording = {
  isRecording: () => false,
  finish: () => Promise.resolve(null),
  discard: () => undefined,
};

const toInt16 = (sample: number) => Math.round(Math.max(-1, Math.min(1, sample)) * INT16_MAX);

const mixToPcm = (channels: ReadonlyArray<Float32Array>) =>
  Int16Array.from({ length: channels[0]?.length ?? 0 }, (_, index) =>
    toInt16(channels.reduce((sum, channel) => sum + (channel[index] ?? 0), 0) / channels.length),
  );

const decodePcm = async (blob: Blob) => {
  const context = new OfflineAudioContext(1, 1, CALL_PRECONNECT_SAMPLE_RATE);
  const decoded = await context.decodeAudioData(await blob.arrayBuffer());

  return mixToPcm(
    Array.from({ length: decoded.numberOfChannels }, (_, channel) =>
      decoded.getChannelData(channel),
    ),
  );
};

const recordFrom = (track: MediaStreamTrack): PreconnectRecording => {
  const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(new MediaStream([track]), mimeType ? { mimeType } : {});
  const chunks: Blob[] = [];
  const state = { done: false };
  const startedAt = performance.now();
  const stopped = new Promise<void>((resolve) =>
    recorder.addEventListener("stop", () => resolve(), { once: true }),
  );

  const end = () => {
    state.done = true;
    clearTimeout(expire);
    if (recorder.state !== "inactive") recorder.stop();
  };

  const discard = () => {
    end();
    chunks.length = 0;
  };

  const expire = setTimeout(discard, Duration.toMillis(PRECONNECT_MAX));

  recorder.addEventListener("dataavailable", ({ data }) => {
    if (data.size > 0 && !state.done) chunks.push(data);
  });
  recorder.start();

  const finish = async () => {
    if (state.done) return null;

    clearTimeout(expire);
    if (recorder.state !== "inactive") recorder.stop();

    const durationMs = Math.min(CALL_PRECONNECT_MAX_MS, Math.round(performance.now() - startedAt));

    await stopped;
    state.done = true;

    const pcm =
      chunks.length === 0
        ? null
        : await decodePcm(new Blob(chunks, { type: recorder.mimeType })).catch(() => null);

    return pcm === null || pcm.length === 0 ? null : { pcm, durationMs };
  };

  const isRecording = () => !state.done && recorder.state === "recording";

  return { isRecording, finish, discard };
};

export const startPreconnectRecording = (track: MediaStreamTrack) => {
  if (typeof MediaRecorder === "undefined") return NO_RECORDING;

  try {
    return recordFrom(track);
  } catch {
    return NO_RECORDING;
  }
};

const roundTripMs = async (track: LocalAudioTrack) => {
  const seconds = (await track.getSenderStats().catch(() => undefined))?.roundTripTime ?? 0;

  return Number.isFinite(seconds)
    ? Math.min(CALL_PRECONNECT_RTT_MAX_MS, Math.max(0, Math.round(seconds * 1000)))
    : 0;
};

interface MarkPreconnectOptions {
  readonly recording: PreconnectRecording;
  readonly api: PreconnectApi | undefined;
}

export const markPreconnect = async ({ recording, api }: MarkPreconnectOptions) => {
  if (api === undefined || !recording.isRecording()) return undefined;

  await api.start().catch(() => undefined);

  return api;
};

const isListener = (identity: string) => parseCallIdentity(identity).kind === "agent";

const withoutOverlap = (capture: PreconnectCapture, overlapMs: number) => {
  const overlap = Math.max(0, Math.round(overlapMs));
  const keep = capture.pcm.length - Math.round((overlap * CALL_PRECONNECT_SAMPLE_RATE) / 1000);

  return keep > 0
    ? { pcm: capture.pcm.subarray(0, keep), durationMs: Math.max(0, capture.durationMs - overlap) }
    : null;
};

interface DeliverPreconnectOptions {
  readonly room: Room;
  readonly track: LocalAudioTrack;
  readonly recording: PreconnectRecording;
  readonly marked: Promise<PreconnectApi | undefined>;
}

export const deliverPreconnect = ({ room, track, recording, marked }: DeliverPreconnectOptions) => {
  const cleanups: Array<() => void> = [];
  const cancelled = Promise.withResolvers<false>();
  const heard = { track: false, listener: false, trackAt: 0 };

  const on = <E extends keyof RoomEventCallbacks>(event: E, handler: RoomEventCallbacks[E]) => {
    room.on(event, handler);
    cleanups.push(() => room.off(event, handler));
  };

  const listenerActive = () =>
    heard.listener ||
    Array.from(room.remoteParticipants.values()).some(
      ({ identity, isActive }) => isActive && isListener(identity),
    );

  const expire = setTimeout(() => cancelled.resolve(false), Duration.toMillis(PRECONNECT_MAX));
  const subscribed = new Promise<true>((resolve) => {
    const settle = () => {
      if (heard.track && listenerActive()) resolve(true);
    };

    on("localTrackSubscribed", (publication) => {
      if (!heard.track && publication.track === track) {
        heard.track = true;
        heard.trackAt = performance.now();
      }
      settle();
    });
    on("participantActive", ({ identity }) => {
      heard.listener ||= isListener(identity);
      settle();
    });
    on("participantConnected", settle);
  });
  const uploadTo = marked.catch(() => undefined);

  on("disconnected", () => cancelled.resolve(false));

  const send = async () => {
    if (!(await Promise.race([subscribed, cancelled.promise]))) return;

    const stoppedAt = performance.now();
    const recorded = await recording.finish();
    const capture = recorded && withoutOverlap(recorded, stoppedAt - heard.trackAt);
    const api = await Promise.race([uploadTo, cancelled.promise]);

    if (capture === null || !api) return;

    await api.upload({ ...capture, rttMs: await roundTripMs(track) });
  };

  void send()
    .catch(() => undefined)
    .finally(() => {
      clearTimeout(expire);
      recording.discard();

      for (const cleanup of cleanups) cleanup();
    });

  return () => cancelled.resolve(false);
};
