import type { QuietWindowArrival, QuietWindowConfig, QuietWindowState } from "./types.ts";
import { Duration, Option } from "effect";

const deadlineOf = (
  { startedAt, lastActivityAt, count }: Omit<QuietWindowState, "deadlineAt">,
  config: QuietWindowConfig,
) => {
  const deadline = Math.min(
    lastActivityAt + Duration.toMillis(config.quietPeriod),
    startedAt + Duration.toMillis(config.maximumDuration),
  );

  return count >= (config.maximumCount ?? Number.POSITIVE_INFINITY)
    ? Math.min(deadline, lastActivityAt)
    : deadline;
};

const windowed = (window: Omit<QuietWindowState, "deadlineAt">, config: QuietWindowConfig) => {
  const state = { ...window, deadlineAt: deadlineOf(window, config) };

  return { deadlineAt: state.deadlineAt, state };
};

export interface AdvanceQuietWindowOptions {
  readonly state: Option.Option<QuietWindowState>;
  readonly arrival: QuietWindowArrival;
  readonly config: QuietWindowConfig;
}

export const advanceQuietWindow = ({ state, arrival, config }: AdvanceQuietWindowOptions) =>
  Option.match(state, {
    onNone: () =>
      windowed(
        {
          throughActivityId: arrival.id,
          startedAt: arrival.occurredAt,
          lastActivityAt: arrival.occurredAt,
          count: 1,
        },
        config,
      ),
    onSome: (current) =>
      arrival.id > current.throughActivityId
        ? windowed(
            {
              throughActivityId: arrival.id,
              startedAt: current.startedAt,
              lastActivityAt: Math.max(current.lastActivityAt, arrival.occurredAt),
              count: current.count + 1,
            },
            config,
          )
        : { deadlineAt: current.deadlineAt, state: current },
  });

export interface CompleteQuietWindowOptions {
  readonly state: QuietWindowState;
  readonly digestedThroughId: string;
  readonly config: QuietWindowConfig;
}

export const completeQuietWindow = ({
  state,
  digestedThroughId,
  config,
}: CompleteQuietWindowOptions) =>
  state.throughActivityId <= digestedThroughId
    ? Option.none()
    : Option.some(
        windowed(
          {
            throughActivityId: state.throughActivityId,
            startedAt: state.lastActivityAt,
            lastActivityAt: state.lastActivityAt,
            count: 1,
          },
          config,
        ).state,
      );
