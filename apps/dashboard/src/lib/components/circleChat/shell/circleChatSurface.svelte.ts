import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { createContext } from "svelte";
import { useCircle } from "$lib/hooks/useCircle.svelte";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
import { circleChatSurfaceState } from "./circleViews";

class CircleChatSurface {
  readonly #flag = useCircleChatFlag();
  #circle;
  #teamId;
  #settled;
  #state;

  constructor(slug: () => string) {
    this.#circle = useCircle(slug);
    this.#teamId = $derived(this.#circle.circle?.id);
    this.#settled = $derived.by(() => {
      const query = this.#circle.thisCircleQuery;

      return !query.stale && (query.complete || query.notFound || query.error !== undefined);
    });
    this.#state = $derived.by(() => {
      const team = this.#circle.thisCircle;
      const circle =
        team === undefined
          ? undefined
          : { kind: team.kind, external: team.external, chatCapable: isChatCapableCircle(team) };

      return circleChatSurfaceState({ flag: this.#flag.flagValue, circle, settled: this.#settled });
    });
  }

  get state() {
    return this.#state;
  }

  get teamId() {
    return this.#teamId;
  }
}

const [getCircleChatSurface, setCircleChatSurface] = createContext<CircleChatSurface>();

export const provideCircleChatSurface = (slug: () => string) =>
  setCircleChatSurface(new CircleChatSurface(slug));

export const useCircleChatSurface = () => getCircleChatSurface();
