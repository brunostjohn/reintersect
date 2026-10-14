import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
import type { CallMirror } from "$lib/components/calls/callMirror";
import type { CallRecord } from "$lib/components/calls/callRecord";
import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
import { setContext } from "svelte";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

export type CallsStoryQueryState = "loading" | "error" | "ready";

export interface CallsStoryZeroOptions {
  state?: () => CallsStoryQueryState;
  calls?: () => readonly CallRecord[];
  mirrors?: () => readonly CallMirror[];
  views?: (queryName: string | undefined) => unknown;
  mutations?: () => "succeed" | "hang";
  onMaterialize?: (queryName: string | undefined) => void;
}

const STORY_SESSION = {
  memberId: "member-ada",
  orgId: "organization-story",
  userId: "user-ada",
};

const noOp = () => undefined;

const MIRROR_QUERIES = new Set(["calls.mirrorsForPost", "calls.liveMirrorsForTeam"]);

const CALL_QUERIES = new Set(["calls.forPost", "calls.liveForTeam", "calls.statesForPost"]);

export const setCallsStoryZero = ({
  state = () => "ready",
  calls = () => [],
  mirrors = () => [],
  views = () => undefined,
  mutations = () => "succeed",
  onMaterialize = noOp,
}: CallsStoryZeroOptions) => {
  const rowsFor = (queryName: string | undefined) => {
    if (MIRROR_QUERIES.has(queryName ?? "")) return mirrors();
    if (CALL_QUERIES.has(queryName ?? "")) return calls();

    return undefined;
  };

  const viewFor = (queryName: string | undefined) => {
    const rows = rowsFor(queryName);

    if (rows === undefined) return { current: views(queryName), details: COMPLETE };

    switch (state()) {
      case "loading":
        return { current: [], details: UNKNOWN };
      case "error":
        return { current: [], details: ERRORED };
      case "ready":
        return { current: rows, details: COMPLETE };
    }
  };

  const settle = () =>
    mutations() === "hang"
      ? new Promise<never>(noOp)
      : Promise.resolve({ type: "success" as const });

  setQueryClientContext(new QueryClient());
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), noOp);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "calls-storybook",
    context: STORY_SESSION,
    current: {},
    destroyView: noOp,
    mutateRaw: () => ({ client: settle(), server: settle() }),
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      queryName: string | undefined,
    ) => {
      onMaterialize(queryName);

      return {
        get current() {
          return viewFor(queryName).current;
        },
        get details() {
          return viewFor(queryName).details;
        },
        destroy: noOp,
        updateTTL: noOp,
      };
    },
  });
};
