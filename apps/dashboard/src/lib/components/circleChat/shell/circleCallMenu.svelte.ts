import type { ChatCallStartState } from "./chatCallStart.svelte";
import type { CircleCallMenu } from "./types";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { goto } from "$app/navigation";
import { callPath } from "$lib/components/calls/callPaths";
import { copyCallLink } from "$lib/components/calls/copyCallLink";
import { useZeroQuery } from "$lib/components/zero";

export interface CircleCallMenuInputs {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly start: ChatCallStartState;
  readonly onSchedule: () => void;
}

export class CircleCallMenuState implements CircleCallMenu {
  readonly #inputs: () => CircleCallMenuInputs;
  readonly #liveQuery;

  constructor(inputs: () => CircleCallMenuInputs) {
    this.#inputs = inputs;
    this.#liveQuery = useZeroQuery(() => {
      const { teamId, start } = this.#inputs();

      return start.enabled && teamId !== "" ? queries.calls.liveForTeam({ teamId }) : undefined;
    });
  }

  readonly #live = $derived.by(() =>
    Option.getOrUndefined(
      Array.findFirst(this.#liveQuery.current ?? [], ({ id, postId, presentCount, shareToken }) =>
        postId === null ? Option.none() : Option.some({ id, postId, presentCount, shareToken }),
      ),
    ),
  );

  readonly #label = $derived.by(() => {
    const live = this.#live;

    if (live === undefined) return m.calls_action_start();

    return live.presentCount > 0
      ? m.calls_action_join_with_present({ count: live.presentCount })
      : m.calls_action_join();
  });

  get ready() {
    return this.#liveQuery.complete;
  }

  get pending() {
    return this.#inputs().start.pending;
  }

  get live() {
    return this.#live !== undefined;
  }

  get presentCount() {
    return this.#live?.presentCount ?? 0;
  }

  get label() {
    return this.#label;
  }

  get startNew() {
    return this.#live === undefined ? undefined : () => void this.#inputs().start.start();
  }

  get schedule() {
    return this.#inputs().onSchedule;
  }

  get copyLink() {
    const live = this.#live;

    if (live === undefined) return undefined;

    const { id, postId, shareToken } = live;

    return () => void copyCallLink({ callId: id, postId, shareToken, source: "menu" });
  }

  get upcomingAt() {
    return null;
  }

  get nowMs() {
    return Date.now();
  }

  request = async () => {
    const live = this.#live;
    const { teamSlug, start } = this.#inputs();

    if (live === undefined) return start.start();

    await goto(callPath({ teamSlug, postId: live.postId, callId: live.id }), {
      state: { callEntry: { skipPreview: false, source: "circle_chat" } },
    });
  };
}

export const useCircleCallMenu = (inputs: () => CircleCallMenuInputs) =>
  new CircleCallMenuState(inputs);
