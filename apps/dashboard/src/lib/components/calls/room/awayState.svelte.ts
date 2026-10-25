import type { Room } from "livekit-client";
import type {
  CallAwayState,
  CallCatchUp,
  CallHeadline,
  CallListenerState,
  CallLiveItem,
  CallMoment,
  CallTranscriptLine,
} from "$lib/components/calls/types";
import type { CallRoomEvent } from "./types";
import { CALL_AWAY_UNTIL_ATTRIBUTE } from "@reintersect/effect/schema";
import { Array, Effect, Order, Schedule } from "effect";
import { catchUpFor } from "./catchUp";
import { parseCallIdentity } from "./participantView";

export const MAX_AWAY_MS = 4 * 60 * 60_000;

export interface CallAwayLive {
  readonly listener: CallListenerState | null;
  readonly moments: readonly CallMoment[];
  readonly items: readonly CallLiveItem[];
  readonly headline: CallHeadline | null;
  readonly transcript: readonly CallTranscriptLine[];
}

export interface CallAwayOptions {
  readonly room: () => Room | null;
  readonly live: CallAwayLive;
  readonly now: () => number;
  readonly selfIdentity: () => string;
  readonly timelineOriginMs: () => number | null;
  readonly mute: () => Promise<unknown>;
  readonly onEvent?: (event: CallRoomEvent) => void;
}

interface AwayInterval {
  readonly fromMs: number | null;
  readonly toMs: number | null;
  readonly listenerStates: readonly CallListenerState[];
}

const ATTRIBUTE_RETRY = Schedule.jittered(Schedule.spaced("500 millis"));

export class CallAway {
  readonly #options: CallAwayOptions;
  #away = $state.raw<CallAwayState | null>(null);
  #returnedCatchUp = $state.raw<CallCatchUp | null>(null);
  #listenerStates: readonly CallListenerState[] = [];
  #sinceTimelineMs: number | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: CallAwayOptions) {
    this.#options = options;
  }

  get away() {
    return this.#away;
  }

  get returnedCatchUp() {
    return this.#returnedCatchUp;
  }

  stepOut = (untilMs: number) => {
    const nowMs = this.#options.now();
    const current = this.#away;

    if (untilMs <= nowMs || untilMs - nowMs > MAX_AWAY_MS) return;

    this.#clearTimer();
    this.#listenerStates = current === null ? this.#currentListener() : this.#listenerStates;
    this.#sinceTimelineMs = current === null ? this.#timelineMs(nowMs) : this.#sinceTimelineMs;
    this.#away = { untilMs, sinceMs: current?.sinceMs ?? nowMs };
    this.#returnedCatchUp = null;
    this.#timer = setTimeout(this.comeBack, untilMs - nowMs);
    void Effect.runPromise(Effect.tryPromise(() => this.#options.mute()).pipe(Effect.ignore));
    void this.#publish(String(untilMs));
    this.#options.onEvent?.({
      type: "steppedOut",
      minutes: Math.round((untilMs - nowMs) / 60_000),
    });
  };

  comeBack = () => {
    const away = this.#away;

    if (away === null) return;

    const returnedAtMs = this.#options.now();
    const listenerStates = this.#listenerStates;
    const fromMs = this.#sinceTimelineMs;

    this.#clearTimer();
    this.#away = null;
    this.#listenerStates = [];
    this.#sinceTimelineMs = null;
    void this.#publish("");
    this.#returnedCatchUp = this.#catchUp({
      fromMs,
      toMs: this.#timelineMs(returnedAtMs),
      listenerStates,
    });
    this.#options.onEvent?.({
      type: "returned",
      awaySeconds: Math.round((returnedAtMs - away.sinceMs) / 1000),
    });
  };

  dismissCatchUp = () => {
    this.#returnedCatchUp = null;
  };

  noteListener() {
    if (this.#away !== null) {
      this.#listenerStates = [...this.#listenerStates, ...this.#currentListener()];
    }
  }

  reset() {
    this.#clearTimer();
    this.#away = null;
    this.#listenerStates = [];
    this.#sinceTimelineMs = null;
  }

  #catchUp({ fromMs, toMs, listenerStates }: AwayInterval) {
    const self = parseCallIdentity(this.#options.selfIdentity());

    if (fromMs === null || toMs === null) return null;
    if (self.kind !== "member" || listenerStates.length === 0) return null;

    return catchUpFor({
      items: this.#options.live.items,
      headline: this.#options.live.headline,
      fromMs,
      toMs,
      selfMemberId: self.id,
      listenerStates,
    });
  }

  #timelineMs(wallClockMs: number) {
    const { transcript, moments } = this.#options.live;
    const heard = [
      ...Array.map(transcript, ({ startMs }) => startMs),
      ...Array.map(moments, ({ atMs }) => atMs),
    ];

    return Array.match(heard, {
      onEmpty: () => {
        const origin = this.#options.timelineOriginMs();

        return origin === null ? null : wallClockMs - origin;
      },
      onNonEmpty: (atMs) => Array.max(atMs, Order.number),
    });
  }

  #currentListener() {
    const state = this.#options.live.listener;

    return state === null ? [] : [state];
  }

  #clearTimer() {
    if (this.#timer !== null) clearTimeout(this.#timer);

    this.#timer = null;
  }

  #publish(value: string) {
    const participant = this.#options.room()?.localParticipant;

    if (participant === undefined) return Promise.resolve();

    return Effect.runPromise(
      Effect.tryPromise(() =>
        participant.setAttributes({ [CALL_AWAY_UNTIL_ATTRIBUTE]: value }),
      ).pipe(Effect.retry({ times: 1, schedule: ATTRIBUTE_RETRY }), Effect.ignore),
    );
  }
}
