import type { CircleMembershipInput } from "./circleSignals";
import { useInterval } from "@reintersect/ui";
import { queries } from "@reintersect/zero";
import { Array, Duration, Option } from "effect";
import { page } from "$app/state";
import { useZeroQuery } from "$lib/components/zero";
import { useUnreadCounts } from "$lib/hooks";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
import { buildCircleSignals } from "./circleSignals";

export const CIRCLE_SIGNALS_TICK = Duration.minutes(1);

const CIRCLE_ROUTE_PREFIX = "/(app)/circles/[slug]";

export class CircleSignalsState {
  readonly #memberships = useZeroQuery(() => queries.circles.myCircles());
  readonly #waiting = useZeroQuery(() => queries.circles.waitingOnMe());
  readonly #mentions = useZeroQuery(() => queries.circles.myUnreadMentions());
  readonly #unread = useUnreadCounts();
  readonly #chatFlag = useCircleChatFlag();
  #now = $state(Date.now());

  readonly #signals = $derived(this.signalsOf(this.#memberships.current ?? []));
  readonly #currentTeamId = $derived.by(() => {
    if (!page.route.id?.startsWith(CIRCLE_ROUTE_PREFIX)) return undefined;

    return Option.getOrUndefined(
      Option.map(
        Array.findFirst(this.#signals, ({ team }) => team.slug === page.params.slug),
        ({ teamId }) => teamId,
      ),
    );
  });

  constructor() {
    useInterval(() => ({
      time: CIRCLE_SIGNALS_TICK,
      autoStart: true,
      execute: () => {
        this.#now = Date.now();
      },
    }));
  }

  get signals() {
    return this.#signals;
  }

  signalsOf<M extends CircleMembershipInput>(memberships: ReadonlyArray<M>) {
    return buildCircleSignals({
      memberships,
      waiting: this.#waiting.current ?? [],
      mentions: this.#mentions.current ?? [],
      unreadCounts: this.#unread.circleCounts,
      chatEnabled: this.#chatFlag.flagValue === true,
      now: this.#now,
    });
  }

  get now() {
    return this.#now;
  }

  get currentTeamId() {
    return this.#currentTeamId;
  }

  get loading() {
    return this.#memberships.loading;
  }

  get incompleteWithData() {
    return this.#memberships.incompleteWithData;
  }

  get notFound() {
    return this.#memberships.notFound;
  }

  get error() {
    return this.#memberships.error;
  }

  refetch() {
    this.#memberships.refetch();
  }
}

export const useCircleSignals = () => new CircleSignalsState();
