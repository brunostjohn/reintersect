import { Array, Option, pipe } from "effect";

export const MAX_SEND_CHECKPOINTS = 600;

export interface SendCheckpoint {
  readonly offsetMs: number;
  readonly wallMs: number;
}

export interface SendClock {
  readonly sentMs: number;
  readonly checkpoints: ReadonlyArray<SendCheckpoint>;
}

export const EMPTY_SEND_CLOCK: SendClock = { sentMs: 0, checkpoints: [] };

export interface RecordSendOptions {
  readonly clock: SendClock;
  readonly durationMs: number;
  readonly wallMs: number;
}

export const recordSend = ({ clock, durationMs, wallMs }: RecordSendOptions) => ({
  sentMs: clock.sentMs + durationMs,
  checkpoints: Array.takeRight(
    Array.append(clock.checkpoints, { offsetMs: clock.sentMs, wallMs }),
    MAX_SEND_CHECKPOINTS,
  ),
});

export const wallMsAt = ({ checkpoints }: SendClock, offsetMs: number) =>
  pipe(
    Array.findLast(checkpoints, (checkpoint) => checkpoint.offsetMs <= offsetMs),
    Option.orElse(() => Array.head(checkpoints)),
    Option.map((checkpoint) => checkpoint.wallMs + offsetMs - checkpoint.offsetMs),
  );

export const pruneBefore = (clock: SendClock, offsetMs: number) =>
  pipe(
    Array.findLastIndex(clock.checkpoints, (checkpoint) => checkpoint.offsetMs <= offsetMs),
    Option.match({
      onNone: () => clock,
      onSome: (index) => ({ ...clock, checkpoints: Array.drop(clock.checkpoints, index) }),
    }),
  );
