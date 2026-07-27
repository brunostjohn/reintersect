import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

class ManagedCirclesStore {
  #circlesQuery;
  #current;

  constructor() {
    this.#circlesQuery = useZeroQuery(() => queries.circles.myCircles());
    this.#current = $derived(
      this.#circlesQuery.current
        .flatMap(({ role, team }) =>
          (role === "owner" || role === "admin") && team
            ? [
                {
                  emoji: team.emoji,
                  name: team.name,
                  slug: team.slug,
                  visibility: team.visibility,
                },
              ]
            : [],
        )
        .toSorted((a, b) => a.name.localeCompare(b.name)),
    );
  }

  get current() {
    return this.#current;
  }
}

export const useManagedCircles = () => new ManagedCirclesStore();
