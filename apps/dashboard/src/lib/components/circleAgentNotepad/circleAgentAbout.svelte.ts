import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks";
import { isFailed, isKnown } from "./queryState";

const ABOUT_WAIT_MS = 2000;

interface CircleAgentAboutOptions {
  readonly teamId: string | undefined;
  readonly membershipKnown: boolean;
}

class CircleAgentAbout {
  readonly #flag = useFeatureFlag(
    () => CIRCLE_AGENT_FLAG,
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  readonly #circleId;
  readonly #membershipKnown;
  readonly #teamId;
  readonly #routinesQuery;
  readonly #watchesQuery;
  #waitedFor = $state<string>();
  readonly #schedules;
  readonly #settled;

  constructor(options: () => CircleAgentAboutOptions) {
    this.#circleId = $derived(options().teamId);
    this.#membershipKnown = $derived(options().membershipKnown);
    this.#teamId = $derived(this.#flag.flagValue === true ? this.#circleId : undefined);
    this.#routinesQuery = useZeroQuery(() =>
      this.#teamId === undefined
        ? undefined
        : queries.circleAgentNotepad.circleRoutines({ teamId: this.#teamId }),
    );
    this.#watchesQuery = useZeroQuery(() =>
      this.#teamId === undefined
        ? undefined
        : queries.circleAgentNotepad.circleWatches({ teamId: this.#teamId }),
    );

    this.#schedules = $derived([
      ...Array.map(this.#routinesQuery.stale ? [] : (this.#routinesQuery.current ?? []), (row) => ({
        kind: "routine" as const,
        row,
      })),
      ...Array.map(this.#watchesQuery.stale ? [] : (this.#watchesQuery.current ?? []), (row) => ({
        kind: "watch" as const,
        row,
      })),
    ]);
    this.#settled = $derived.by(() => {
      if (this.#circleId !== undefined && this.#waitedFor === this.#circleId) return true;
      if (!this.#flag.flagResolved) return false;
      if (this.#flag.flagValue !== true) return true;
      if (this.#teamId === undefined) return false;

      return this.#membershipKnown && isKnown(this.#routinesQuery) && isKnown(this.#watchesQuery);
    });

    $effect(() => {
      const circleId = this.#circleId;

      if (circleId === undefined) return;

      const timeout = setTimeout(() => {
        this.#waitedFor = circleId;
      }, ABOUT_WAIT_MS);

      return () => clearTimeout(timeout);
    });
  }

  get enabled() {
    return this.#flag.flagValue === true;
  }

  get settled() {
    return this.#settled;
  }

  get schedules() {
    return this.#schedules;
  }

  get schedulesFailed() {
    return (
      (isFailed(this.#routinesQuery) || isFailed(this.#watchesQuery)) &&
      this.#schedules.length === 0
    );
  }
}

export type CircleAgentAboutState = CircleAgentAbout;

export const useCircleAgentAbout = (options: () => CircleAgentAboutOptions) =>
  new CircleAgentAbout(options);
