import type { CallStateInput } from "./callCardState";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { getContext, setContext } from "svelte";
import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { deriveCallCardState } from "./callCardState";

const CIRCLE_CALLS_CTX_KEY = "circleCalls";

const visibleNow = <TCall extends CallStateInput>(calls: readonly TCall[]) => {
  const nowMs = Date.now();

  return Array.filter(calls, (call) => deriveCallCardState(call, nowMs) !== "hidden");
};

export class CircleCalls {
  readonly #teamId: () => string | null;
  readonly #flag;
  readonly #liveQuery;
  readonly #connection;
  readonly #liveMirrorQuery;

  constructor(teamId: () => string | null) {
    this.#teamId = teamId;
    this.#flag = useFeatureFlag(
      () => "calls",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#liveQuery = useZeroQuery(() => {
      const id = this.callsTeamId;

      return id === null ? undefined : queries.calls.liveForTeam({ teamId: id });
    });
    this.#connection = useCircleConnection(() =>
      this.#flag.flagValue ? (teamId() ?? undefined) : undefined,
    );
    this.#liveMirrorQuery = useZeroQuery(() => {
      const id = this.mirrorsTeamId;

      return id === null ? undefined : queries.calls.liveMirrorsForTeam({ teamId: id });
    });
  }

  readonly #mirrorTeamId = $derived.by(() => {
    const { identity } = this.#connection;

    if (identity === undefined) return null;

    const hostsMirrors = identity.peers.some(
      ({ id, kind }) => kind === "reintersect" && id !== identity.ownPeerId,
    );

    return hostsMirrors ? this.#teamId() : null;
  });

  readonly #live = $derived.by(() => [
    ...(this.#liveQuery.current ?? []),
    ...(this.#liveMirrorQuery.current ?? []),
  ]);

  get callsTeamId() {
    return this.#flag.flagValue ? this.#teamId() : null;
  }

  get mirrorsTeamId() {
    return this.#mirrorTeamId;
  }

  liveForPost = (postId: string) =>
    pipe(
      this.#live,
      Array.findFirst((call) => call.postId === postId && call.status === "live"),
      Option.getOrUndefined,
    );
}

export const provideCircleCalls = (teamId: () => string | null) =>
  setContext(CIRCLE_CALLS_CTX_KEY, new CircleCalls(teamId));

export const useCircleCalls = () => getContext<CircleCalls | undefined>(CIRCLE_CALLS_CTX_KEY);

export const usePostCallCount = (postId: () => string) => {
  const circleCalls = useCircleCalls();

  if (circleCalls === undefined) return { current: 0 };

  const callsQuery = useZeroQuery(() => {
    const teamId = circleCalls.callsTeamId;

    return teamId === null ? undefined : queries.calls.statesForPost({ postId: postId(), teamId });
  });
  const mirrorsQuery = useZeroQuery(() => {
    const teamId = circleCalls.mirrorsTeamId;

    return teamId === null ? undefined : queries.calls.mirrorsForPost({ postId: postId(), teamId });
  });

  const count = $derived(
    Array.filter(
      visibleNow([...(callsQuery.current ?? []), ...(mirrorsQuery.current ?? [])]),
      (call) => call.postId === postId(),
    ).length,
  );

  return {
    get current() {
      return count;
    },
  };
};
