import type { CallRoomView } from "$lib/components/calls/room/types";
import type { CallTranscriptLine } from "$lib/components/calls/types";
import type { RecorderHearingState } from "./types";
import { Array, Duration } from "effect";
import { untrack } from "svelte";
import { voicesOfDevice } from "$lib/components/calls/room/liveSpeakers";

export const HEARING_WINDOW = Duration.seconds(10);

export const PAUSE_SETTLE = Duration.seconds(3);

export const SUBSCRIPTION_SETTLE = Duration.seconds(1);

interface RecorderHearingOptions {
  readonly room: () => CallRoomView;
  readonly now?: () => number;
}

interface HearingAttempt {
  readonly joinedAtMs: number;
  readonly earlierLines: ReadonlySet<string>;
}

const lineIds = (lines: readonly CallTranscriptLine[]) => new Set(Array.map(lines, ({ id }) => id));

export class RecorderHearing {
  readonly #room: () => CallRoomView;
  readonly #now: () => number;
  #attempt = $state.raw<HearingAttempt | null>(null);
  #confirmed = $state(false);
  #expired = $state(false);
  #subscriptionSettled = $state(false);
  #lapsed = $state(false);

  readonly #deviceIdentities = $derived.by(() => {
    const { local, voices } = this.#room();

    return new Set([
      local.identity,
      ...Array.map(voicesOfDevice(voices, local.identity), ({ voiceIdentity }) => voiceIdentity),
    ]);
  });

  readonly #heard = $derived.by(() => {
    const room = this.#room();
    const attempt = this.#attempt;

    if (attempt === null || room.listener !== "listening" || !room.local.micEnabled) return false;

    const tracked = Array.some(
      room.trackModes ?? [],
      ({ deviceIdentity }) => deviceIdentity === room.local.identity,
    );
    const spoke = Array.some(
      room.transcript,
      ({ id, participantIdentity }) =>
        !attempt.earlierLines.has(id) && this.#deviceIdentities.has(participantIdentity),
    );

    return tracked || spoke || this.#subscriptionSettled;
  });

  readonly #state = $derived.by((): RecorderHearingState => {
    if (this.#heard) return "listening";
    if (!this.#confirmed) return this.#expired ? "notListening" : "starting";

    return this.#lapsed ? "paused" : "listening";
  });

  constructor(options: RecorderHearingOptions) {
    this.#room = options.room;
    this.#now = options.now ?? Date.now;

    $effect(() => {
      const { joinedAtMs, phase } = this.#room();
      const connected = phase === "connected" || phase === "reconnecting";

      untrack(() => {
        if (!connected || joinedAtMs === null || this.#attempt?.joinedAtMs === joinedAtMs) return;

        this.#attempt = { joinedAtMs, earlierLines: lineIds(this.#room().transcript) };
        this.#confirmed = false;
        this.#expired = false;
        this.#lapsed = false;
      });
    });

    $effect(() => {
      const attempt = this.#attempt;

      if (attempt === null || this.#confirmed) return;

      const left = Duration.toMillis(HEARING_WINDOW) - (untrack(this.#now) - attempt.joinedAtMs);
      const timer = setTimeout(() => (this.#expired = true), Math.max(0, left));

      return () => clearTimeout(timer);
    });

    $effect(() => {
      if (this.#heard) this.#confirmed = true;
    });

    $effect(() => {
      if (!this.#room().micSubscribed) {
        this.#subscriptionSettled = false;
        return;
      }

      const timer = setTimeout(
        () => (this.#subscriptionSettled = true),
        Duration.toMillis(SUBSCRIPTION_SETTLE),
      );

      return () => clearTimeout(timer);
    });

    $effect(() => {
      if (!this.#confirmed || this.#heard) {
        this.#lapsed = false;
        return;
      }

      const timer = setTimeout(() => (this.#lapsed = true), Duration.toMillis(PAUSE_SETTLE));

      return () => clearTimeout(timer);
    });
  }

  get state() {
    return this.#state;
  }
}
