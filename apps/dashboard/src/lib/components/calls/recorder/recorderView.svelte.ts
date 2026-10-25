import type { CallContextSource } from "$lib/components/calls/panel/context/types";
import type { CallRoomView } from "$lib/components/calls/room/types";
import { Array, Option, pipe } from "effect";
import { useCallContext } from "$lib/components/calls/panel/context/useCallContext.svelte";
import {
  attributedVoiceName,
  currentVoiceIdentity,
  isMultiVoiceDevice,
  liveVoiceNumbers,
  voicesOfDevice,
} from "$lib/components/calls/room/liveSpeakers";
import { buildSections } from "./recorderDocument";
import { useRecorderOutline } from "./recorderOutline.svelte";

interface RecorderViewOptions {
  readonly room: () => CallRoomView;
  readonly callId: () => string;
  readonly contextEnabled: () => boolean;
  readonly contextSource?: CallContextSource;
}

export class RecorderView {
  readonly #room: () => CallRoomView;
  readonly #context;
  readonly #outline;

  constructor(options: RecorderViewOptions) {
    this.#room = options.room;
    this.#context = useCallContext({
      callId: options.callId,
      memberIds: () => this.#memberIds,
      enabled: options.contextEnabled,
      topicsRevision: () => this.#room().topics?.revision ?? null,
      source: options.contextSource,
    });
    this.#outline = useRecorderOutline({
      headline: () => this.#room().headline,
      topics: () => this.#room().topics,
      context: () => (options.contextEnabled() ? this.#context.context : undefined),
    });
  }

  readonly #memberIds = $derived.by(() =>
    Array.dedupe([
      ...Array.filterMap(this.#room().participants, ({ memberId }) =>
        Option.fromNullable(memberId),
      ),
      ...Array.filterMap(this.#room().voices, ({ memberId }) => Option.fromNullable(memberId)),
    ]),
  );

  readonly #voices = $derived.by(() =>
    voicesOfDevice(this.#room().voices, this.#room().local.identity),
  );

  readonly #names = $derived.by(() => {
    const { voices } = this.#room();
    const numbers = liveVoiceNumbers(voices);

    return new Map(
      Array.map(voices, (voice) => [voice.voiceIdentity, attributedVoiceName(voice, numbers)]),
    );
  });

  readonly #speakingIdentity = $derived.by(() =>
    this.#room().local.isSpeaking
      ? currentVoiceIdentity({ lines: this.#room().transcript, voices: this.#voices })
      : null,
  );

  readonly #sections = $derived.by(() =>
    buildSections({
      starts: this.#outline.starts,
      items: this.#room().items,
      echoes: this.#room().echoes,
      anchoredNotes: this.#outline.notes,
    }),
  );

  readonly #now = $derived.by(() => {
    const room = this.#room();
    const speaker = room.local.isSpeaking
      ? pipe(
          Array.last(room.transcript),
          Option.map(({ name }) => name),
          Option.getOrNull,
        )
      : null;

    return { speaker, headline: room.headline?.text ?? null };
  });

  readonly #started = $derived.by(() => {
    const room = this.#room();

    return room.transcript.length > 0 || room.items.length > 0 || room.headline !== null;
  });

  readonly #voicesUnavailable = $derived.by(() => {
    const room = this.#room();
    const { identity } = room.local;

    return (
      room.roomDevice &&
      room.listener === "listening" &&
      room.trackModes !== null &&
      !isMultiVoiceDevice(room.trackModes, identity) &&
      Array.some(room.transcript, ({ participantIdentity }) => participantIdentity === identity)
    );
  });

  get voices() {
    return this.#voices;
  }

  get speakingIdentity() {
    return this.#speakingIdentity;
  }

  get sections() {
    return this.#sections;
  }

  get now() {
    return this.#now;
  }

  get started() {
    return this.#started;
  }

  get voicesUnavailable() {
    return this.#voicesUnavailable;
  }

  get micBlocked() {
    return this.#room().deviceError?.kind === "audioinput";
  }

  get micTrack() {
    return pipe(
      Array.findFirst(this.#room().participants, ({ isLocal }) => isLocal),
      Option.flatMapNullable(({ micTrack }) => micTrack?.mediaStreamTrack),
      Option.getOrNull,
    );
  }

  nameOf = (identity: string | null, fallback: string | null) =>
    (identity === null ? undefined : this.#names.get(identity)) ?? fallback;
}

export const useRecorderView = (options: RecorderViewOptions) => new RecorderView(options);
