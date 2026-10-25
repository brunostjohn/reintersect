import type { Attachment } from "svelte/attachments";
import { Effect, Option, Schema } from "effect";
import { untrack } from "svelte";
import { on } from "svelte/events";
import { SvelteMap } from "svelte/reactivity";

export const VOICE_MEMO_SPEEDS = [1, 1.25, 1.5, 2] as const;

export type VoiceMemoSpeed = (typeof VOICE_MEMO_SPEEDS)[number];

const STORAGE_PREFIX = "reintersect.voiceMemo.speed.";

const MS_PER_SECOND = 1000;

const StoredSpeed = Schema.parseJson(Schema.Literal(...VOICE_MEMO_SPEEDS));

const decodeSpeed = Schema.decodeUnknownOption(StoredSpeed);

const readSpeed = (memberId: string) => {
  try {
    return globalThis.localStorage?.getItem(`${STORAGE_PREFIX}${memberId}`) ?? null;
  } catch {
    return null;
  }
};

const writeSpeed = (memberId: string, speed: VoiceMemoSpeed) => {
  try {
    globalThis.localStorage?.setItem(`${STORAGE_PREFIX}${memberId}`, JSON.stringify(speed));
  } catch {
    return;
  }
};

class VoiceMemoSpeedPreference {
  readonly #speeds = new SvelteMap<string, VoiceMemoSpeed>();

  get = (memberId: string): VoiceMemoSpeed =>
    this.#speeds.get(memberId) ??
    Option.getOrElse(decodeSpeed(readSpeed(memberId) ?? ""), (): VoiceMemoSpeed => 1);

  set = (memberId: string, speed: VoiceMemoSpeed) => {
    this.#speeds.set(memberId, speed);
    writeSpeed(memberId, speed);
  };
}

export const voiceMemoSpeed = new VoiceMemoSpeedPreference();

const audible: { current: HTMLAudioElement | null } = { current: null };

export interface VoiceMemoPlaybackOptions {
  readonly memberId: () => string;
  readonly durationMs: () => number;
}

export interface VoiceMemoSeekOptions {
  readonly play?: boolean;
}

export class VoiceMemoPlayback {
  readonly #options: VoiceMemoPlaybackOptions;
  #audio = $state.raw<HTMLAudioElement | null>(null);
  #playing = $state(false);
  #currentMs = $state(0);

  constructor(options: VoiceMemoPlaybackOptions) {
    this.#options = options;

    $effect(() => {
      const audio = this.#audio;
      const { speed } = this;
      if (audio === null) return;

      audio.defaultPlaybackRate = speed;
      audio.playbackRate = speed;
    });
  }

  get playing() {
    return this.#playing;
  }

  get currentMs() {
    return this.#currentMs;
  }

  get speed() {
    return voiceMemoSpeed.get(this.#options.memberId());
  }

  get progress() {
    const durationMs = this.#options.durationMs();

    return durationMs > 0 ? Math.min(1, Math.max(0, this.#currentMs / durationMs)) : 0;
  }

  attach: Attachment<HTMLAudioElement> = (audio) => {
    const frame = { id: 0 };
    const sync = () => {
      this.#currentMs = audio.currentTime * MS_PER_SECOND;
    };
    const tick = () => {
      sync();
      frame.id = requestAnimationFrame(tick);
    };
    const removers = [
      on(audio, "play", () => {
        if (audible.current !== null && audible.current !== audio) audible.current.pause();
        audible.current = audio;
        this.#playing = true;
        frame.id = requestAnimationFrame(tick);
      }),
      on(audio, "pause", () => {
        this.#playing = false;
        cancelAnimationFrame(frame.id);
        sync();
      }),
      on(audio, "ended", () => {
        audio.currentTime = 0;
        sync();
      }),
      on(audio, "seeked", sync),
    ];

    untrack(() => {
      this.#audio = audio;
    });

    return () => {
      cancelAnimationFrame(frame.id);
      for (const remove of removers) remove();
      if (audible.current === audio) audible.current = null;
      this.#audio = null;
    };
  };

  play = () => {
    const audio = this.#audio;
    if (audio === null) return;

    Effect.runFork(Effect.tryPromise(() => audio.play()).pipe(Effect.ignore));
  };

  toggle = () => {
    if (this.#audio?.paused === false) this.#audio.pause();
    else this.play();
  };

  seek = (ms: number, { play = false }: VoiceMemoSeekOptions = {}) => {
    const audio = this.#audio;
    const clamped = Math.min(Math.max(0, ms), this.#options.durationMs());

    this.#currentMs = clamped;
    if (audio === null) return;

    audio.currentTime = clamped / MS_PER_SECOND;
    if (play) this.play();
  };

  setSpeed = (speed: VoiceMemoSpeed) => {
    voiceMemoSpeed.set(this.#options.memberId(), speed);
  };
}
