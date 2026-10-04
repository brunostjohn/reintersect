import type { CallStateInput } from "./callCardState";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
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
  readonly #query;
  readonly #connection;
  readonly #mirrorQuery;

  constructor(teamId: () => string | null) {
    this.#teamId = teamId;
    this.#flag = useFeatureFlag(
      () => "calls",
      () => ({ inDevValue: true, fallbackValue: false }),
    );
    this.#query = useZeroQuery(() => {
      const id = teamId();

      return this.#flag.flagValue && id !== null
        ? queries.calls.forTeam({ teamId: id })
        : undefined;
    });
    this.#connection = useCircleConnection(() =>
      this.#flag.flagValue ? (teamId() ?? undefined) : undefined,
    );
    this.#mirrorQuery = useZeroQuery(() => {
      const id = this.#mirrorTeamId;

      return id === null ? undefined : queries.calls.mirrorsForTeam({ teamId: id });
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

  readonly #visibleByPost = $derived.by(() =>
    Array.groupBy(
      visibleNow([...(this.#query.current ?? []), ...(this.#mirrorQuery.current ?? [])]),
      ({ postId }) => postId,
    ),
  );

  liveForPost = (postId: string) =>
    this.#visibleByPost[postId]?.find(({ status }) => status === "live");

  countForPost = (postId: string) => this.#visibleByPost[postId]?.length ?? 0;
}

export const provideCircleCalls = (teamId: () => string | null) =>
  setContext(CIRCLE_CALLS_CTX_KEY, new CircleCalls(teamId));

export const useCircleCalls = () => getContext<CircleCalls | undefined>(CIRCLE_CALLS_CTX_KEY);
