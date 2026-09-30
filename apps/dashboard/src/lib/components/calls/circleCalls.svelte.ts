import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { getContext, setContext } from "svelte";
import { useZeroQuery } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { deriveCallCardState } from "./callCardState";

const CIRCLE_CALLS_CTX_KEY = "circleCalls";

export class CircleCalls {
  readonly #flag;
  readonly #query;

  constructor(teamId: () => string | null) {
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
  }

  readonly #visibleByPost = $derived.by(() => {
    const nowMs = Date.now();

    return Array.groupBy(
      Array.filter(
        this.#query.current ?? [],
        (call) => deriveCallCardState(call, nowMs) !== "hidden",
      ),
      ({ postId }) => postId,
    );
  });

  liveForPost = (postId: string) =>
    this.#visibleByPost[postId]?.find(({ status }) => status === "live");

  countForPost = (postId: string) => this.#visibleByPost[postId]?.length ?? 0;
}

export const provideCircleCalls = (teamId: () => string | null) =>
  setContext(CIRCLE_CALLS_CTX_KEY, new CircleCalls(teamId));

export const useCircleCalls = () => getContext<CircleCalls | undefined>(CIRCLE_CALLS_CTX_KEY);
