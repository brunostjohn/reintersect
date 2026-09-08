import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export const GENERAL_CIRCLE_SLUG = "general";
export const HOME_LANDING_PATH = "/";

export interface LandingCircle {
  emoji: string;
  name: string;
  slug: string;
  visibility: "public" | "private" | "connect";
}

export const resolveLandingCircle = (circles: readonly LandingCircle[]) =>
  circles.find(({ slug }) => slug === GENERAL_CIRCLE_SLUG) ??
  circles.find(({ visibility }) => visibility === "public");

export const circleLandingPath = (circle: LandingCircle | undefined) =>
  circle === undefined ? HOME_LANDING_PATH : `/circles/${circle.slug}`;

class CircleLandingStore {
  #circlesQuery;
  #circles;
  #circle;
  #path;

  constructor() {
    this.#circlesQuery = useZeroQuery(() => queries.circles.myCircles());
    this.#circles = $derived(
      this.#circlesQuery.current?.flatMap(({ team }) =>
        team
          ? [
              {
                emoji: team.emoji,
                name: team.name,
                slug: team.slug,
                visibility: team.visibility,
              },
            ]
          : [],
      ) ?? [],
    );
    this.#circle = $derived(resolveLandingCircle(this.#circles));
    this.#path = $derived(circleLandingPath(this.#circle));
  }

  get complete() {
    return this.#circlesQuery.complete;
  }

  get circle() {
    return this.#circle;
  }

  get path() {
    return this.#path;
  }
}

export const useCircleLanding = () => new CircleLandingStore();
